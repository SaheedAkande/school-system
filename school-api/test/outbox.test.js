// The outbox and the worker: queued once, sent once, retried sensibly, never lost.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { processOutbox } from "../src/notify/outbox.js";
import { startTestApp } from "../support/testApp.js";
 
let app;
let schoolId;
let khan;     // the parent of Amina
let t0;       // the moment each test starts
 
before(async () => {
  app = await startTestApp();
});
 
after(async () => {
  await app.stop();
});
 
beforeEach(async () => {
  await app.reset({ fees: true });
  schoolId = (await app.pool.query("SELECT id FROM schools WHERE slug = 'my-school'")).rows[0].id;
  khan = (await app.pool.query("SELECT id FROM users WHERE email = 'khan@myschool.test'")).rows[0].id;
  t0 = app.clock.now;
});
 
const n = () => app.stores.notificationStore.forSchool(schoolId);
const rows = async (where = "1 = 1", params = []) =>
  (await app.pool.query("SELECT * FROM notifications WHERE " + where + " ORDER BY created_at, id", params)).rows;
const at = (seconds) => new Date(t0.getTime() + seconds * 1000);
const queue = (key = "k1", extra = {}) =>
  n().enqueue({ userId: khan, kind: "test", dedupeKey: key, email: { subject: "Hi", body: "Hello Mr Khan" }, sms: "Hi by text", now: t0, ...extra });
 
test("email is on by default. Text messages need a phone number AND a clear yes", async () => {
  assert.deepEqual(await queue("a"), { queued: 1, duplicates: 0, notSubscribed: 0 });      // no phone: email only
 
  await n().setPhone(khan, "+14155550123");
  assert.deepEqual(await queue("b"), { queued: 1, duplicates: 0, notSubscribed: 1 });      // a phone, but no yes yet
 
  await n().setPref(khan, "sms", true);
  assert.deepEqual(await queue("c"), { queued: 2, duplicates: 0, notSubscribed: 0 });      // now both
  const sms = await rows("channel = 'sms'");
  assert.equal(sms.length, 1);
  assert.equal(sms[0].to_address, "+14155550123");
  assert.equal(sms[0].subject, null);
});
 
test("someone who turned email off gets no email", async () => {
  await n().setPref(khan, "email", false);
  assert.deepEqual(await queue("a"), { queued: 0, duplicates: 0, notSubscribed: 1 });
  assert.equal((await rows()).length, 0);
  await n().setPref(khan, "email", true);
  assert.equal((await queue("a")).queued, 1);
});
 
test("the same message is queued only once", async () => {
  assert.equal((await queue("same")).queued, 1);
  assert.deepEqual(await queue("same"), { queued: 0, duplicates: 1, notSubscribed: 0 });
  assert.equal((await rows()).length, 1);
  assert.equal((await queue("different")).queued, 1);
});
 
test("a person who is no longer active, or does not exist, gets nothing", async () => {
  await app.pool.query("UPDATE users SET is_active = $2 WHERE id = $1", [khan, false]);
  assert.deepEqual(await queue("a"), { queued: 0, duplicates: 0, notSubscribed: 0 });
  assert.deepEqual(await n().enqueue({ userId: "ghost", kind: "t", dedupeKey: "g", email: { subject: "x", body: "y" }, now: t0 }), { queued: 0, duplicates: 0, notSubscribed: 0 });
});
 
test("the worker sends what is due, once, and tells the provider the message id", async () => {
  await queue("a");
  await queue("b");
  const first = await app.tick();
  assert.deepEqual(first.sent, { claimed: 2, sent: 2, retried: 0, failed: 0 });
  assert.equal(app.mail.sent.length, 2);
 
  const stored = await rows();
  assert.ok(stored.every((r) => r.status === "sent" && r.sent_at && r.attempts === 1));
  assert.deepEqual(app.mail.sent.map((m) => m.id).sort(), stored.map((r) => r.id).sort()); // the id doubles as an idempotency key
  assert.equal(app.mail.sent[0].to, "khan@myschool.test");
  assert.equal(app.mail.sent[0].subject, "Hi");
 
  assert.equal((await app.tick()).sent.claimed, 0);   // nothing left to do
  assert.equal(app.mail.sent.length, 2);              // and nothing was sent twice
});
 
test("a message scheduled for later waits for its time", async () => {
  await queue("later", { now: at(3600) });
  assert.equal((await app.tick(t0)).sent.claimed, 0);
  assert.equal((await app.tick(at(3599))).sent.claimed, 0);
  assert.equal((await app.tick(at(3600))).sent.sent, 1);
});
 
test("a busy service is tried again later, waiting longer each time", async () => {
  app.mail.failNext(2);
  await queue("a");
 
  assert.equal((await app.tick(t0)).sent.retried, 1);
  let r = (await rows())[0];
  assert.deepEqual([r.status, r.attempts, r.last_error], ["queued", 1, "The service is busy"]);
  assert.equal(new Date(r.next_attempt_at).getTime(), at(30).getTime());          // first wait: 30 seconds
 
  assert.equal((await app.tick(at(10))).sent.claimed, 0);                         // too early
  assert.equal((await app.tick(at(31))).sent.retried, 1);
  r = (await rows())[0];
  assert.equal(r.attempts, 2);
  assert.equal(new Date(r.next_attempt_at).getTime(), at(31 + 60).getTime());     // second wait: 60 seconds
 
  assert.equal((await app.tick(at(100))).sent.sent, 1);                           // the third try works
  r = (await rows())[0];
  assert.deepEqual([r.status, r.attempts, r.last_error], ["sent", 3, null]);
  assert.equal(app.mail.sent.length, 1);                                          // one message, however many tries
});
 
test("a permanent failure is not tried again", async () => {
  app.mail.failNext(1, { permanent: true });
  await queue("a");
  assert.equal((await app.tick(t0)).sent.failed, 1);
  const r = (await rows())[0];
  assert.deepEqual([r.status, r.last_error], ["failed", "The address was rejected"]);
  assert.equal((await app.tick(at(99999))).sent.claimed, 0);
  assert.equal(app.mail.attempts, 1);
});
 
test("after five tries it gives up, and says so", async () => {
  app.mail.failNext(10);
  await queue("a");
  for (let i = 0; i < 4; i++) assert.equal((await app.tick(at(10000 * (i + 1)))).sent.retried, 1);
  assert.equal((await app.tick(at(60000))).sent.failed, 1);     // the fifth failure is the last
  const r = (await rows())[0];
  assert.deepEqual([r.status, r.attempts], ["failed", 5]);
  assert.equal((await app.tick(at(999999))).sent.claimed, 0);
});
 
test("a message stuck as 'sending' (the worker crashed) is picked up again after the lock runs out", async () => {
  await queue("a");
  const outbox = app.stores.notificationStore.outbox;
  const taken = await outbox.claimDue({ now: t0, batch: 10, lockSeconds: 300 }); // claimed... and then the worker "crashes"
  assert.equal(taken.length, 1);
  assert.equal((await rows())[0].status, "sending");
 
  assert.equal((await app.tick(at(60))).sent.claimed, 0);       // still locked: someone may be working on it
  const later = await app.tick(at(301));
  assert.equal(later.sent.sent, 1);
  assert.equal((await rows())[0].attempts, 2);                  // the crashed try counted
});
 
test("one round sends at most the batch size, and the rest wait for the next round", async () => {
  for (const key of ["a", "b", "c"]) await queue(key);
  const run = () => processOutbox({ outbox: app.stores.notificationStore.outbox, providers: { email: app.mail, sms: app.sms }, now: t0, batch: 2 });
  assert.equal((await run()).claimed, 2);
  assert.equal((await run()).claimed, 1);
  assert.equal((await run()).claimed, 0);
});
 
test("two workers at the same moment never take the same message", async () => {
  for (const key of ["a", "b", "c", "d"]) await queue(key);
  const outbox = app.stores.notificationStore.outbox;
  const [x, y] = await Promise.all([
    outbox.claimDue({ now: t0, batch: 3, lockSeconds: 300 }),
    outbox.claimDue({ now: t0, batch: 3, lockSeconds: 300 })
  ]);
  const all = [...x, ...y].map((m) => m.id);
  assert.equal(all.length, 4);
  assert.equal(new Set(all).size, 4);
});
 
test("a message for a channel with no provider fails at once instead of waiting forever", async () => {
  await n().setPhone(khan, "+14155550123");
  await n().setPref(khan, "sms", true);
  await queue("a");
  const only = await processOutbox({ outbox: app.stores.notificationStore.outbox, providers: { email: app.mail }, now: t0 });
  assert.deepEqual([only.sent, only.failed], [1, 1]);
  const failed = (await rows("status = 'failed'"))[0];
  assert.equal(failed.channel, "sms");
  assert.match(failed.last_error, /No provider/);
});