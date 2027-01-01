// My own message settings, the unsubscribe link, and the administrator's outbox view.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { unsubscribeToken } from "../src/lib/contact.js";
import { NOTIFY_SECRET, startTestApp } from "../support/testApp.js";
 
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
const idOf = async (email) => (await app.pool.query("SELECT id FROM users WHERE email = $1", [email])).rows[0].id;
const unsubscribe = (body) => app.call("POST", "/api/notifications/unsubscribe", { body }); // no cookie: signed out
 
test("everyone starts with email on and text messages off", async () => {
  for (const cookie of [p.admin, p.ada, p.parent, p.student]) {
    const res = await as(cookie, "GET", "/api/notifications/me");
    assert.equal(res.status, 200);
    assert.equal(res.body.email.enabled, true);
    assert.deepEqual(res.body.sms, { phone: null, enabled: false });
  }
  assert.equal((await as(p.parent, "GET", "/api/notifications/me")).body.email.address, "khan@myschool.test");
  assert.equal((await app.call("GET", "/api/notifications/me")).status, 401);
});
 
test("a person can add a phone number, turn texts on, and turn email off", async () => {
  const res = await as(p.parent, "PUT", "/api/notifications/me", { phone: "+14155550123", smsEnabled: true, emailEnabled: false });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { email: { address: "khan@myschool.test", enabled: false }, sms: { phone: "+14155550123", enabled: true } });
  assert.deepEqual((await as(p.parent, "GET", "/api/notifications/me")).body, res.body);
  assert.equal((await as(p.ada, "GET", "/api/notifications/me")).body.email.enabled, true); // other people are untouched
});
 
test("settings are checked: a real number, a plain yes or no, and a number before texts", async () => {
  for (const phone of ["0801234567", "+1 415 555 0123", "+123", "hello", 14155550123, ""]) {
    assert.equal((await as(p.parent, "PUT", "/api/notifications/me", { phone })).status, 400, String(phone));
  }
  assert.equal((await as(p.parent, "PUT", "/api/notifications/me", { emailEnabled: "yes" })).status, 400);
  assert.equal((await as(p.parent, "PUT", "/api/notifications/me", { smsEnabled: 1 })).status, 400);
  assert.equal((await as(p.parent, "PUT", "/api/notifications/me", { smsEnabled: true })).status, 400); // no number yet
  assert.deepEqual((await as(p.parent, "GET", "/api/notifications/me")).body.sms, { phone: null, enabled: false });
});
 
test("removing the phone number also turns texts off, and adding one again does not turn them back on", async () => {
  await as(p.parent, "PUT", "/api/notifications/me", { phone: "+14155550123", smsEnabled: true });
  const removed = await as(p.parent, "PUT", "/api/notifications/me", { phone: null });
  assert.deepEqual(removed.body.sms, { phone: null, enabled: false });
  const again = await as(p.parent, "PUT", "/api/notifications/me", { phone: "+14155550123" });
  assert.deepEqual(again.body.sms, { phone: "+14155550123", enabled: false }); // a new yes is needed
});
 
test("the link in an email really does turn email off for that person only", async () => {
  await as(p.admin, "POST", "/api/fees/reminders", {});
  await app.tick();
  const link = new URL(app.mail.sent[0].body.match(/open: (\S+)/)[1]);
  const body = { userId: link.searchParams.get("u"), channel: link.searchParams.get("c"), token: link.searchParams.get("t") };
  assert.equal(link.pathname, "/unsubscribe");
 
  assert.deepEqual((await unsubscribe(body)).body, { ok: true });         // signed out: no cookie
  assert.equal((await as(p.parent, "GET", "/api/notifications/me")).body.email.enabled, false);
  assert.equal((await as(p.ada, "GET", "/api/notifications/me")).body.email.enabled, true);
  assert.deepEqual((await unsubscribe(body)).body, { ok: true });         // pressing it again is fine
 
  app.clock.advance(24 * 60);
  const next = await as(p.admin, "POST", "/api/fees/reminders", {});
  assert.deepEqual([next.body.queued, next.body.notSubscribed], [0, 1]);  // and the next reminder respects it
});
 
test("an unsubscribe link cannot be forged or reused for someone else", async () => {
  const khan = await idOf("khan@myschool.test");
  const ada = await idOf("ada@myschool.test");
  const good = unsubscribeToken(NOTIFY_SECRET, khan, "email");
  const cases = [
    { userId: khan, channel: "email", token: "forged" },
    { userId: khan, channel: "email", token: unsubscribeToken("another-secret", khan, "email") },
    { userId: ada, channel: "email", token: good },                        // Khan's token, Ada's id
    { userId: khan, channel: "sms", token: good },                         // wrong channel
    { userId: khan, channel: "fax", token: unsubscribeToken(NOTIFY_SECRET, khan, "fax") },
    { userId: "ghost", channel: "email", token: unsubscribeToken(NOTIFY_SECRET, "ghost", "email") }, // a valid signature for nobody
    { userId: khan, channel: "email" }, {}
  ];
  for (const body of cases) assert.equal((await unsubscribe(body)).status, 400, JSON.stringify(body));
  assert.equal((await as(p.parent, "GET", "/api/notifications/me")).body.email.enabled, true);
  assert.equal((await as(p.ada, "GET", "/api/notifications/me")).body.email.enabled, true);
});
 
test("the administrator sees the outbox, with counts, and can filter it", async () => {
  await as(p.admin, "POST", "/api/announcements", { title: "News", body: "Hello", audience: "staff", sendEmail: true });
  app.mail.failNext(1, { permanent: true });
  await app.tick();
 
  const all = await as(p.admin, "GET", "/api/notifications");
  assert.equal(all.status, 200);
  assert.deepEqual(all.body.counts, { queued: 0, sending: 0, sent: 2, failed: 1 });
  assert.equal(all.body.notifications.length, 3);
  assert.ok(all.body.notifications.every((m) => !("body" in m)));          // the list does not carry message text
 
  const failed = await as(p.admin, "GET", "/api/notifications?status=failed");
  assert.equal(failed.body.notifications.length, 1);
  assert.equal(failed.body.notifications[0].lastError, "The address was rejected");
  assert.equal((await as(p.admin, "GET", "/api/notifications?status=lost")).status, 400);
});
 
test("a failed message can be retried by an administrator, and then it goes out", async () => {
  await as(p.admin, "POST", "/api/fees/reminders", {});
  app.mail.failNext(1, { permanent: true });
  await app.tick();
  const failed = (await as(p.admin, "GET", "/api/notifications?status=failed")).body.notifications[0];
 
  assert.equal((await as(p.admin, "POST", "/api/notifications/ghost/retry")).status, 404);
  assert.equal((await as(p.ada, "POST", "/api/notifications/" + failed.id + "/retry")).status, 403);
  assert.equal((await as(p.admin, "POST", "/api/notifications/" + failed.id + "/retry")).status, 200);
  assert.equal((await as(p.admin, "POST", "/api/notifications/" + failed.id + "/retry")).status, 409); // it is queued now, not failed
 
  await app.tick();
  assert.equal(app.mail.sent.length, 1);
  assert.equal((await as(p.admin, "GET", "/api/notifications")).body.counts.sent, 1);
});
 
test("only administrators see the outbox", async () => {
  for (const cookie of [p.ada, p.parent, p.student]) {
    assert.equal((await as(cookie, "GET", "/api/notifications")).status, 403);
  }
});
 
test("one school never sees or retries another school's messages", async () => {
  await as(p.admin, "POST", "/api/fees/reminders", {});
  app.mail.failNext(1, { permanent: true });
  await app.tick();
  const failed = (await as(p.admin, "GET", "/api/notifications?status=failed")).body.notifications[0];
 
  assert.deepEqual((await as(p.bAdmin, "GET", "/api/notifications")).body.counts, { queued: 0, sending: 0, sent: 0, failed: 0 });
  assert.equal((await as(p.bAdmin, "POST", "/api/notifications/" + failed.id + "/retry")).status, 404);
});
 
test("routes only ever add to the outbox: none of them sends a message itself", async () => {
  const folder = new URL("../src/routes/", import.meta.url);
  for (const file of (await readdir(folder)).filter((name) => name.endsWith(".js"))) {
    const text = await readFile(new URL(file, folder), "utf-8");
    assert.doesNotMatch(text, /\.send\(|createConsoleProvider|createMemoryProvider|nodemailer|fetch\(/, file + " must not send messages");
  }
});