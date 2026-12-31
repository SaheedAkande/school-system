// Online payments: starting one, and the provider's message that settles it
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createSandboxProvider } from "../src/payments/provider.js";
import { WEBHOOK_SECRET, provider, startTestApp } from "../support/testApp.js";
 
let app;
let p;
 
before(async () => {
  app = await startTestApp();
});
 
after(async () => {
  await app.stop();
});
 
beforeEach(async () => {
  await app.reset({ fees: true, hilltop: true });
  p = await app.demoPeople({ hilltop: true });
});
 
const as = (...args) => app.as(...args);
const balance = async (id) => (await as(p.admin, "GET", "/api/accounts/" + id)).body.balanceMinor;
 
// A parent starts paying
async function startPayment(cookie, studentId, amountMinor, headers) {
  return app.call("POST", "/api/accounts/" + studentId + "/pay", { cookie, body: { amountMinor }, headers });
}
 
// The provider's message, sent the way a provider sends it: raw bytes, a signature, no cookie
async function sendWebhook({ rawBody, headers }) {
  const response = await fetch(app.baseUrl + "/api/payments/webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: rawBody.toString("utf-8")
  });
  return { status: response.status, body: await response.json() };
}
 
const event = (reference, outcome, amountMinor, eventId = "evt_" + Math.random()) =>
  provider.buildSignedEvent({ eventId, outcome, reference, amountMinor });
 
test("a parent can start an online payment for their own child", async () => {
  const res = await startPayment(p.parent, "s1", 30000);
  assert.equal(res.status, 201);
  assert.equal(res.body.payment.status, "pending");
  assert.equal(res.body.payment.amountMinor, 30000);
  assert.match(res.body.payment.reference, /^pay_[A-Za-z0-9_-]{20,}$/);
  assert.equal(res.body.checkoutUrl, "/pay/sandbox/" + res.body.payment.reference);
  assert.equal(await balance("s1"), 85000); // nothing is paid until the provider says so
  const statement = (await as(p.admin, "GET", "/api/accounts/s1")).body.entries;
  assert.equal(statement.filter((e) => e.kind === "payment").length, 1); // only the sample cash payment
});
 
test("starting a payment is checked", async () => {
  for (const amount of [0, -5, 1.5, "300", null, 85001]) {
    assert.equal((await startPayment(p.parent, "s1", amount)).status, 400, String(amount)); // 85,001 is more than is owed
  }
  assert.equal((await startPayment(p.parent, "s2", 100)).status, 404);   // not their child
  assert.equal((await startPayment(p.student, "s1", 100)).status, 403);
  assert.equal((await startPayment(p.ada, "s1", 100)).status, 403);
  assert.equal((await startPayment(p.admin, "s1", 100)).status, 403);     // online payments are for parents
  assert.equal((await startPayment(p.parent, "s1", 85000)).status, 201);  // exactly the balance is fine
});
 
test("starting the same payment twice (same key) creates one", async () => {
  const key = { "Idempotency-Key": "click-0001-abcdefgh" };
  const first = await startPayment(p.parent, "s1", 1000, key);
  const second = await startPayment(p.parent, "s1", 1000, key);
  assert.equal(first.status, 201);
  assert.equal(second.status, 200);
  assert.equal(second.body.payment.id, first.body.payment.id);
  assert.equal(Number((await app.pool.query("SELECT COUNT(*) AS n FROM payments WHERE status = 'pending'")).rows[0].n), 1);
});
 
test("when the provider confirms, the balance drops and a receipt is issued", async () => {
  const started = await startPayment(p.parent, "s1", 30000);
  const reference = started.body.payment.reference;
 
  const res = await sendWebhook(event(reference, "succeeded", 30000));
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { received: true, result: "succeeded" });
 
  assert.equal(await balance("s1"), 55000);
  const status = await as(p.parent, "GET", "/api/payments/" + started.body.payment.id);
  assert.deepEqual(status.body.payment, { id: started.body.payment.id, status: "succeeded", amountMinor: 30000, receiptNo: 2 });
  const entry = (await as(p.admin, "GET", "/api/accounts/s1")).body.entries.at(-1);
  assert.equal(entry.kind, "payment");
  assert.equal(entry.amountMinor, -30000);
  assert.match(entry.description, /Online payment \(receipt 2\)/);
 
  const receipt = await as(p.parent, "GET", "/api/payments/" + started.body.payment.id + "/receipt");
  assert.equal(receipt.body.receipt.receiptNo, 2);
  assert.equal(receipt.body.receipt.method, "online");
});
 
test("the same message delivered twice credits the account once", async () => {
  const started = await startPayment(p.parent, "s1", 30000);
  const message = event(started.body.payment.reference, "succeeded", 30000, "evt_fixed_id");
 
  assert.equal((await sendWebhook(message)).body.result, "succeeded");
  assert.equal((await sendWebhook(message)).body.result, "duplicate");  // providers DO resend messages
  assert.equal((await sendWebhook(message)).body.result, "duplicate");
  assert.equal(await balance("s1"), 55000);
  assert.equal(Number((await app.pool.query("SELECT COUNT(*) AS n FROM ledger_entries WHERE payment_id = $1", [started.body.payment.id])).rows[0].n), 1);
});
 
test("a second DIFFERENT message for a payment that is already settled changes nothing", async () => {
  const started = await startPayment(p.parent, "s1", 30000);
  const reference = started.body.payment.reference;
  await sendWebhook(event(reference, "succeeded", 30000));
  const again = await sendWebhook(event(reference, "succeeded", 30000)); // a new event id
  assert.equal(again.body.result, "already-processed");
  assert.equal(await balance("s1"), 55000);
});
 
test("a message with a bad signature is refused, and nothing changes", async () => {
  const started = await startPayment(p.parent, "s1", 30000);
  const good = event(started.body.payment.reference, "succeeded", 30000);
 
  const forged = [
    { rawBody: good.rawBody, headers: {} },
    { rawBody: good.rawBody, headers: { "x-sandbox-signature": "0".repeat(64) } },
    { rawBody: Buffer.from(good.rawBody.toString().replace("30000", "1")), headers: good.headers },        // body changed after signing
    createSandboxProvider({ secret: "someone-elses-secret" }).buildSignedEvent({ eventId: "e", outcome: "succeeded", reference: started.body.payment.reference, amountMinor: 30000 })
  ];
  for (const message of forged) {
    const res = await sendWebhook(message);
    assert.equal(res.status, 401);
    assert.equal(res.body.error, "Invalid signature");
  }
  assert.equal(await balance("s1"), 85000);
  assert.equal((await as(p.parent, "GET", "/api/payments/" + started.body.payment.id)).body.payment.status, "pending");
  assert.equal(Number((await app.pool.query("SELECT COUNT(*) AS n FROM payment_events")).rows[0].n), 0);
});
 
test("a payment of the wrong amount is not credited", async () => {
  const started = await startPayment(p.parent, "s1", 30000);
  const res = await sendWebhook(event(started.body.payment.reference, "succeeded", 100)); // 1.00 instead of 300.00
  assert.equal(res.body.result, "amount-mismatch");
  assert.equal(await balance("s1"), 85000);
  assert.equal((await as(p.parent, "GET", "/api/payments/" + started.body.payment.id)).body.payment.status, "failed");
});
 
test("a failed payment is recorded as failed, and cannot be revived by a later message", async () => {
  const started = await startPayment(p.parent, "s1", 30000);
  const reference = started.body.payment.reference;
  assert.equal((await sendWebhook(event(reference, "failed", 30000))).body.result, "failed");
  assert.equal((await as(p.parent, "GET", "/api/payments/" + started.body.payment.id)).body.payment.status, "failed");
 
  assert.equal((await sendWebhook(event(reference, "succeeded", 30000))).body.result, "already-processed");
  assert.equal(await balance("s1"), 85000);
  assert.equal((await as(p.parent, "GET", "/api/payments/" + started.body.payment.id + "/receipt")).status, 404); // no receipt without payment
});
 
test("a message about a payment we do not know is acknowledged and ignored", async () => {
  const res = await sendWebhook(event("pay_does_not_exist", "succeeded", 5000));
  assert.equal(res.status, 200);
  assert.equal(res.body.result, "ignored");
});
 
test("messages that are not valid events are refused", async () => {
  // properly signed, but not an event we understand
  const body = '{"hello":"world"}';
  const headers = { "x-sandbox-signature": createHmac("sha256", WEBHOOK_SECRET).update(body).digest("hex") };
  const unknown = await sendWebhook({ rawBody: Buffer.from(body), headers });
  assert.equal(unknown.status, 400);
  assert.equal(unknown.body.error, "Unrecognised event");
 
  // not even JSON
  const broken = await fetch(app.baseUrl + "/api/payments/webhook", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{oops"
  });
  assert.equal(broken.status, 400);
  // not JSON content at all: there are no raw bytes to check
  const text = await fetch(app.baseUrl + "/api/payments/webhook", { method: "POST", body: "hello" });
  assert.equal(text.status, 400);
});
 
test("the sandbox checkout page settles a payment through the same signed door", async () => {
  const started = await startPayment(p.parent, "s1", 30000);
  const reference = started.body.payment.reference;
 
  assert.equal((await app.call("POST", "/api/sandbox/complete", { body: { reference: "ghost", outcome: "succeeded" } })).status, 404);
  assert.equal((await app.call("POST", "/api/sandbox/complete", { body: { reference, outcome: "maybe" } })).status, 400);
 
  const done = await app.call("POST", "/api/sandbox/complete", { body: { reference, outcome: "succeeded" } });
  assert.equal(done.status, 200);
  assert.equal(done.body.result, "succeeded");
  assert.equal(done.body.paymentId, started.body.payment.id);
  assert.equal(await balance("s1"), 55000);
});
 
test("an online payment in one school is credited to that school only, with its own receipt numbers", async () => {
  const started = await startPayment(p.bParent, "h1", 40000);
  assert.equal(started.status, 201);
  await sendWebhook(event(started.body.payment.reference, "succeeded", 40000));
 
  const hilltop = (await as(p.bAdmin, "GET", "/api/accounts/h1")).body;
  assert.equal(hilltop.currency, "GBP");
  assert.equal(hilltop.balanceMinor, 60000);
  assert.equal((await as(p.bParent, "GET", "/api/payments/" + started.body.payment.id)).body.payment.receiptNo, 1); // Hilltop's first receipt
  assert.equal(await balance("s1"), 85000);                                                                       // the other school is untouched
  assert.equal((await as(p.parent, "GET", "/api/payments/" + started.body.payment.id)).status, 404);
});
 
test("the database refuses a second ledger entry for the same payment, and a receipt without success", async () => {
  const started = await startPayment(p.parent, "s1", 30000);
  await sendWebhook(event(started.body.payment.reference, "succeeded", 30000));
  const row = (await app.pool.query("SELECT id, school_id, student_id FROM payments WHERE id = $1", [started.body.payment.id])).rows[0];
 
  await assert.rejects(() => app.pool.query(
    "INSERT INTO ledger_entries (school_id, student_id, kind, amount_minor, description, payment_id) VALUES ($1, $2, 'payment', -1, 'again', $3)",
    [row.school_id, row.student_id, row.id]
  ));
  await assert.rejects(() => app.pool.query(
    "INSERT INTO payments (school_id, student_id, amount_minor, method, status, reference, receipt_no) VALUES ($1, $2, 5, 'online', 'pending', 'ref_x', 99)",
    [row.school_id, row.student_id]
  ));
});