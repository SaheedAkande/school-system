// A pupil's fee account: statements, office payments, adjustments, reversals, receipts
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startTestApp } from "../support/testApp.js";
 
let app;
let p;
 
before(async () => {
  app = await startTestApp();
});
 
after(async () => {
  await app.stop();
});
 
beforeEach(async () => {
  await app.reset({ fees: true });
  p = await app.demoPeople();
});
 
const as = (...args) => app.as(...args);
const account = (cookie, id) => as(cookie, "GET", "/api/accounts/" + id);
const pay = (id, body, headers) => app.call("POST", "/api/accounts/" + id + "/payments", { cookie: p.admin, body, headers });
 
// A second parent, for a different child, ready to use
async function parentOf(studentId, email) {
  const made = await as(p.admin, "POST", "/api/users", {
    name: "Other Parent", email, role: "parent", password: "Temporary-Pass-123", studentId
  });
  assert.equal(made.status, 201);
  const cookie = await app.login(email, "Temporary-Pass-123");
  await app.call("POST", "/api/auth/change-password", {
    cookie, body: { currentPassword: "Temporary-Pass-123", newPassword: "Another-long-secret-1" }
  });
  return cookie;
}
 
test("a statement lists every entry in order, with the balance after each", async () => {
  const res = await account(p.admin, "s1");
  assert.equal(res.status, 200);
  assert.equal(res.body.currency, "USD");
  assert.equal(res.body.student.name, "Amina Khan");
  assert.equal(res.body.entries.length, 4);
  assert.equal(res.body.entries.filter((e) => e.kind === "charge").length, 3);
 
  const payment = res.body.entries.find((e) => e.kind === "payment");
  assert.equal(payment.amountMinor, -100000);        // a payment REDUCES what is owed
  assert.match(payment.description, /receipt 1/);
 
  assert.equal(res.body.balanceMinor, 85000);
  assert.equal(res.body.entries.at(-1).balanceAfterMinor, 85000);
  const sum = res.body.entries.reduce((total, e) => total + e.amountMinor, 0);
  assert.equal(sum, res.body.balanceMinor);          // the balance IS the sum of the entries
  assert.ok(res.body.entries.every((e) => Number.isInteger(e.amountMinor)));
});
 
test("who may see an account: administrators, and the parent of that child. Nobody else", async () => {
  assert.equal((await account(p.admin, "s1")).status, 200);
  assert.equal((await account(p.parent, "s1")).status, 200);
  assert.equal((await account(p.ada, "s1")).status, 403);      // teachers: no
  assert.equal((await account(p.student, "s1")).status, 403);  // not even the pupil
 
  const notYours = await account(p.parent, "s2");
  const ghost = await account(p.parent, "no-such-student");
  assert.equal(notYours.status, 404);
  assert.deepEqual(notYours.body, ghost.body);
 
  const other = await parentOf("s2", "other@myschool.test");
  assert.equal((await account(other, "s2")).status, 200);
  assert.equal((await account(other, "s1")).status, 404);
});
 
test("the office can record a cash payment, which reduces the balance and gets a receipt number", async () => {
  const res = await pay("s2", { amountMinor: 50000, method: "cash", note: "Paid by the mother" });
  assert.equal(res.status, 201);
  assert.equal(res.body.payment.status, "succeeded");
  assert.equal(res.body.payment.receiptNo, 2); // the sample payment was receipt 1
  assert.equal(res.body.payment.note, "Paid by the mother");
 
  const after = await account(p.admin, "s2");
  assert.equal(after.body.balanceMinor, 185000 - 50000);
  assert.equal(after.body.entries.at(-1).kind, "payment");
 
  const next = await pay("s3", { amountMinor: 1, method: "bank_transfer" });
  assert.equal(next.body.payment.receiptNo, 3); // 1, 2, 3: never repeated, never skipped
});
 
test("a payment is checked", async () => {
  const bad = [
    { amountMinor: 0, method: "cash" }, { amountMinor: -5, method: "cash" }, { amountMinor: 1.5, method: "cash" },
    { amountMinor: "500", method: "cash" }, { amountMinor: 500, method: "bitcoin" }, { amountMinor: 500 },
    { amountMinor: 500, method: "online" },                        // online payments go through the provider
    { amountMinor: 500, method: "cash", note: "x".repeat(201) },
    { amountMinor: 185001, method: "cash" },                       // more than the 185,000 owed
    {}
  ];
  for (const body of bad) {
    assert.equal((await pay("s2", body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await account(p.admin, "s2")).body.balanceMinor, 185000); // nothing was recorded
  assert.equal((await pay("s2", { amountMinor: 185000, method: "cash" })).status, 201); // exactly the balance is fine
  assert.equal((await account(p.admin, "s2")).body.balanceMinor, 0);
  assert.equal((await pay("s2", { amountMinor: 1, method: "cash" })).status, 400);      // nothing left to pay
});
 
test("only administrators can record payments, adjustments or reversals", async () => {
  const entry = (await account(p.admin, "s1")).body.entries[0];
  for (const cookie of [p.parent, p.ada, p.student]) {
    assert.equal((await as(cookie, "POST", "/api/accounts/s1/payments", { amountMinor: 100, method: "cash" })).status, 403);
    assert.equal((await as(cookie, "POST", "/api/accounts/s1/adjustments", { amountMinor: -100, description: "x" })).status, 403);
    assert.equal((await as(cookie, "POST", "/api/fees/entries/" + entry.id + "/reverse", { reason: "x" })).status, 403);
  }
  assert.equal((await account(p.admin, "s1")).body.balanceMinor, 85000);
});
 
test("pressing the button twice records one payment (idempotency key)", async () => {
  const key = { "Idempotency-Key": "form-load-0001-abcd" };
  const first = await pay("s2", { amountMinor: 20000, method: "cash" }, key);
  const second = await pay("s2", { amountMinor: 20000, method: "cash" }, key);
  assert.equal(first.status, 201);
  assert.equal(second.status, 200);
  assert.equal(second.body.duplicate, true);
  assert.equal(second.body.payment.id, first.body.payment.id);
 
  assert.equal((await account(p.admin, "s2")).body.balanceMinor, 185000 - 20000); // charged ONCE
  const count = await app.pool.query("SELECT COUNT(*) AS n FROM payments WHERE student_id = 's2'");
  assert.equal(Number(count.rows[0].n), 1);
});
 
test("a discount lowers the balance, an extra charge raises it, and each needs a reason", async () => {
  const discount = await as(p.admin, "POST", "/api/accounts/s2/adjustments", { amountMinor: -15000, description: "Sibling discount" });
  assert.equal(discount.status, 201);
  assert.equal(discount.body.balanceMinor, 170000);
  assert.equal(discount.body.entries.at(-1).kind, "adjustment");
 
  const extra = await as(p.admin, "POST", "/api/accounts/s2/adjustments", { amountMinor: 2500, description: "Lost library book" });
  assert.equal(extra.body.balanceMinor, 172500);
 
  const bad = [{ amountMinor: 0, description: "x" }, { amountMinor: 1.5, description: "x" }, { amountMinor: "5", description: "x" },
    { amountMinor: -500, description: "" }, { amountMinor: -500 }, { amountMinor: -500, description: "x".repeat(201) }];
  for (const body of bad) {
    assert.equal((await as(p.admin, "POST", "/api/accounts/s2/adjustments", body)).status, 400, JSON.stringify(body));
  }
});
 
test("a mistake is fixed by a reversal. The original stays on the record", async () => {
  const before = (await account(p.admin, "s1")).body;
  const labFee = before.entries.find((e) => e.description === "Lab fee");
 
  const res = await as(p.admin, "POST", "/api/fees/entries/" + labFee.id + "/reverse", { reason: "Pupil left the lab group" });
  assert.equal(res.status, 201);
  assert.equal(res.body.balanceMinor, 85000 - 10000);
  assert.equal(res.body.entries.length, before.entries.length + 1);   // an entry was ADDED...
 
  const original = res.body.entries.find((e) => e.id === labFee.id);
  assert.equal(original.amountMinor, 10000);                          // ...and the original is untouched
  assert.equal(original.reversed, true);
  const reversal = res.body.entries.at(-1);
  assert.equal(reversal.kind, "reversal");
  assert.equal(reversal.amountMinor, -10000);
  assert.equal(reversal.reversesId, labFee.id);
  assert.match(reversal.description, /Pupil left the lab group/);
});
 
test("an entry can be reversed once, a reversal cannot be reversed, and a reason is required", async () => {
  const entry = (await account(p.admin, "s1")).body.entries[0];
  const reverse = (id, reason = "Mistake") => as(p.admin, "POST", "/api/fees/entries/" + id + "/reverse", { reason });
 
  assert.equal((await reverse(entry.id, "")).status, 400);
  assert.equal((await reverse(entry.id, "x".repeat(201))).status, 400);
  assert.equal((await reverse("ghost")).status, 404);
 
  const first = await reverse(entry.id);
  assert.equal(first.status, 201);
  assert.equal((await reverse(entry.id)).status, 409);                 // not twice
  assert.equal((await reverse(first.body.entries.at(-1).id)).status, 400); // not a reversal
});
 
test("reversing a payment puts the money back on the balance", async () => {
  const payment = (await account(p.admin, "s1")).body.entries.find((e) => e.kind === "payment");
  const res = await as(p.admin, "POST", "/api/fees/entries/" + payment.id + "/reverse", { reason: "Cheque bounced" });
  assert.equal(res.body.balanceMinor, 185000); // back to the full amount
});
 
test("the original entries are never changed, whatever happens afterwards", async () => {
  const snapshot = async () => (await app.pool.query("SELECT id, kind, amount_minor, description FROM ledger_entries ORDER BY id")).rows.map((r) => JSON.stringify(r));
  const before = await snapshot();
 
  const entry = (await account(p.admin, "s2")).body.entries[0];
  await as(p.admin, "POST", "/api/fees/entries/" + entry.id + "/reverse", { reason: "Test" });
  await as(p.admin, "POST", "/api/accounts/s3/adjustments", { amountMinor: -1000, description: "Discount" });
  await pay("s4", { amountMinor: 1000, method: "cash" });
  await as(p.admin, "POST", "/api/fees/bill", {});
 
  const after = await snapshot();
  for (const row of before) assert.ok(after.includes(row), "an original entry was changed or removed");
  assert.equal(after.length, before.length + 3);
});
 
test("a receipt shows what was paid, and only the right people may open it", async () => {
  const paymentId = (await account(p.admin, "s1")).body.entries.find((e) => e.kind === "payment").paymentId;
  const parent = await as(p.parent, "GET", "/api/payments/" + paymentId + "/receipt");
  assert.equal(parent.status, 200);
  assert.deepEqual(
    { n: parent.body.receipt.receiptNo, s: parent.body.receipt.school, c: parent.body.receipt.currency, who: parent.body.receipt.student, a: parent.body.receipt.amountMinor, m: parent.body.receipt.method },
    { n: 1, s: "My School", c: "USD", who: "Amina Khan", a: 100000, m: "cash" }
  );
  assert.equal((await as(p.admin, "GET", "/api/payments/" + paymentId + "/receipt")).status, 200);
 
  const other = await parentOf("s2", "other@myschool.test");
  assert.equal((await as(other, "GET", "/api/payments/" + paymentId + "/receipt")).status, 404);
  assert.equal((await as(p.ada, "GET", "/api/payments/" + paymentId + "/receipt")).status, 403);
  assert.equal((await as(p.admin, "GET", "/api/payments/ghost/receipt")).status, 404);
});