// What makes the school send messages: fee reminders, payments, news, live classes.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { provider, startTestApp } from "../support/testApp.js";
 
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
const idOf = async (email) => (await app.pool.query("SELECT id FROM users WHERE email = $1", [email])).rows[0].id;
const subjectsSent = () => app.mail.sent.map((m) => m.subject).sort();
 
// A second parent for a pupil, with their own login
async function addParent(studentId, email) {
  const made = await as(p.admin, "POST", "/api/users", { name: "Second Parent", email, role: "parent", password: "Temporary-Pass-123", studentId });
  assert.equal(made.status, 201);
  return made.body.user.id;
}
 
test("only administrators can send fee reminders", async () => {
  for (const cookie of [p.ada, p.parent, p.student]) assert.equal((await as(cookie, "POST", "/api/fees/reminders", {})).status, 403);
  assert.equal((await as(p.admin, "POST", "/api/fees/reminders", { termId: "ghost" })).status, 400);
});
 
test("a fee reminder goes to the parent of each pupil who owes money, with the amount", async () => {
  const res = await as(p.admin, "POST", "/api/fees/reminders", {});
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { students: 8, recipients: 1, queued: 1, duplicates: 0, notSubscribed: 0 }); // 8 owe, only Amina has a parent account
 
  await app.tick();
  assert.equal(app.mail.sent.length, 1);
  const mail = app.mail.sent[0];
  assert.equal(mail.to, "khan@myschool.test");
  assert.equal(mail.subject, "Fee reminder for Amina Khan");
  assert.match(mail.body, /Dear Mrs Khan/);
  assert.match(mail.body, /\$850\.00/);
  assert.match(mail.body, /\/unsubscribe\?u=/);
});
 
test("pressing the button twice in a day sends one reminder. The next day, another", async () => {
  await as(p.admin, "POST", "/api/fees/reminders", {});
  const again = await as(p.admin, "POST", "/api/fees/reminders", {});
  assert.deepEqual([again.body.queued, again.body.duplicates], [0, 1]);
  await app.tick();
  assert.equal(app.mail.sent.length, 1);
 
  app.clock.advance(24 * 60);
  assert.equal((await as(p.admin, "POST", "/api/fees/reminders", {})).body.queued, 1);
  await app.tick();
  assert.equal(app.mail.sent.length, 2);
});
 
test("a pupil who has paid everything gets no reminder", async () => {
  await as(p.admin, "POST", "/api/accounts/s1/payments", { amountMinor: 85000, method: "cash" });
  const res = await as(p.admin, "POST", "/api/fees/reminders", {});
  assert.deepEqual([res.body.students, res.body.queued], [7, 0]);
});
 
test("every parent of the pupil is told, and a parent who opted out is not", async () => {
  const second = await addParent("s1", "second@myschool.test");
  assert.deepEqual((await as(p.admin, "POST", "/api/fees/reminders", {})).body.queued, 2);
 
  app.clock.advance(24 * 60);
  await app.stores.notificationStore.forSchool((await app.pool.query("SELECT school_id FROM users WHERE id = $1", [second])).rows[0].school_id).setPref(second, "email", false);
  const next = await as(p.admin, "POST", "/api/fees/reminders", {});
  assert.deepEqual([next.body.queued, next.body.notSubscribed], [1, 1]);
});
 
test("a text reminder only goes to a parent who gave a number and said yes", async () => {
  await as(p.parent, "PUT", "/api/notifications/me", { phone: "+14155550123", smsEnabled: true });
  await as(p.admin, "POST", "/api/fees/reminders", {});
  await app.tick();
  assert.equal(app.mail.sent.length, 1);
  assert.equal(app.sms.sent.length, 1);
  assert.equal(app.sms.sent[0].to, "+14155550123");
  assert.match(app.sms.sent[0].body, /Amina Khan has an outstanding balance of \$850\.00/);
});
 
test("when the office records a payment, the parent is told", async () => {
  await as(p.admin, "POST", "/api/accounts/s1/payments", { amountMinor: 20000, method: "cash" });
  await app.tick();
  assert.equal(app.mail.sent.length, 1);
  assert.equal(app.mail.sent[0].subject, "Payment received for Amina Khan (receipt 2)");
  assert.match(app.mail.sent[0].body, /\$200\.00/);
  assert.match(app.mail.sent[0].body, /\$650\.00/); // the balance now
});
 
test("when an online payment arrives, the parent is told once, even if the provider repeats itself", async () => {
  const started = await as(p.parent, "POST", "/api/accounts/s1/pay", { amountMinor: 30000 });
  const message = provider.buildSignedEvent({ eventId: "evt_1", outcome: "succeeded", reference: started.body.payment.reference, amountMinor: 30000 });
  const send = () => fetch(app.baseUrl + "/api/payments/webhook", { method: "POST", headers: { "Content-Type": "application/json", ...message.headers }, body: message.rawBody.toString() });
 
  assert.equal((await send()).status, 200);
  assert.equal((await send()).status, 200); // the repeat
  await app.tick();
  assert.equal(app.mail.sent.length, 1);
  assert.equal(app.mail.sent[0].subject, "Payment received for Amina Khan (receipt 2)");
});
 
test("a failed online payment sends nothing", async () => {
  const started = await as(p.parent, "POST", "/api/accounts/s1/pay", { amountMinor: 30000 });
  const message = provider.buildSignedEvent({ eventId: "evt_f", outcome: "failed", reference: started.body.payment.reference, amountMinor: 30000 });
  await fetch(app.baseUrl + "/api/payments/webhook", { method: "POST", headers: { "Content-Type": "application/json", ...message.headers }, body: message.rawBody.toString() });
  await app.tick();
  assert.equal(app.mail.sent.length, 0);
});
 
test("a problem with messages never undoes a payment", async () => {
  await app.pool.query("ALTER TABLE notifications RENAME TO notifications_away");
  const quiet = console.error;
  console.error = () => {};
  try {
    const res = await as(p.admin, "POST", "/api/accounts/s1/payments", { amountMinor: 20000, method: "cash" });
    assert.equal(res.status, 201); // the money was received, and recorded
    assert.equal((await as(p.admin, "GET", "/api/accounts/s1")).body.balanceMinor, 65000);
  } finally {
    console.error = quiet;
    await app.pool.query("ALTER TABLE notifications_away RENAME TO notifications");
  }
});
 
test("a notice can also be sent by email, to the audience it is for", async () => {
  const post = (audience, extra = {}) => as(p.admin, "POST", "/api/announcements", { title: "Sports day", body: "It is on Friday.", audience, sendEmail: true, ...extra });
 
  assert.deepEqual((await post("parents")).body.notified, { recipients: 1, queued: 1, duplicates: 0, notSubscribed: 0 });
  assert.equal((await post("students")).body.notified.queued, 1);   // Amina's own account
  assert.equal((await post("staff")).body.notified.queued, 3);      // the administrator and two teachers
  assert.equal((await post("everyone")).body.notified.queued, 5);
 
  await app.tick();
  assert.equal(app.mail.sent.length, 10);
  assert.ok(app.mail.sent.every((m) => m.subject === "Sports day" && m.body.includes("It is on Friday.")));
});
 
test("a notice is only emailed when asked, and the choice must be a plain yes or no", async () => {
  const quiet = await as(p.admin, "POST", "/api/announcements", { title: "Quiet", body: "No email.", audience: "everyone" });
  assert.equal(quiet.status, 201);
  assert.equal(quiet.body.notified, null);
  await app.tick();
  assert.equal(app.mail.sent.length, 0);
 
  assert.equal((await as(p.admin, "POST", "/api/announcements", { title: "x", body: "y", audience: "everyone", sendEmail: "yes" })).status, 400);
  assert.equal((await as(p.parent, "POST", "/api/announcements", { title: "x", body: "y", audience: "everyone", sendEmail: true })).status, 403);
});
 
test("a notice title with a new line cannot add email headers", async () => {
  await as(p.admin, "POST", "/api/announcements", { title: "Hello\nBcc: spy@evil.test", body: "Body", audience: "parents", sendEmail: true });
  await app.tick();
  assert.equal(app.mail.sent[0].subject, "Hello Bcc: spy@evil.test");
});
 
test("when a live class is scheduled, the class's parents and students are told, but not the teacher", async () => {
  const classId = await app.classId(p.ada, "Grade 6A");
  const res = await as(p.ada, "POST", "/api/live-classes", { classId, title: "Fractions revision", startsAt: "2026-11-02T12:00:00Z", durationMinutes: 45 });
  assert.equal(res.status, 201);
 
  await app.tick(); // four hours before it starts: only the "new" notices go out
  assert.deepEqual(app.mail.sent.map((m) => m.to).sort(), ["amina@myschool.test", "khan@myschool.test"]);
  assert.equal(app.mail.sent[0].subject, "Live class: Fractions revision");
  assert.match(app.mail.sent[0].body, /Mon 2 Nov 2026, 12:00 UTC/);
  assert.match(app.mail.sent[0].body, /Grade 6A/);
});
 
test("an hour before, everyone including the teacher gets one reminder", async () => {
  const classId = await app.classId(p.ada, "Grade 6A");
  await as(p.ada, "POST", "/api/live-classes", { classId, title: "Fractions revision", startsAt: "2026-11-02T10:00:00Z", durationMinutes: 45 });
 
  await app.tick();                                                    // the "new class" notices
  app.mail.reset();
  const early = await app.tick(new Date("2026-11-02T08:30:00Z"));      // still 90 minutes away
  assert.equal(early.reminders.classes, 0);
 
  const soon = await app.tick(new Date("2026-11-02T09:05:00Z"));       // 55 minutes away
  assert.deepEqual([soon.reminders.classes, soon.reminders.queued], [1, 3]);
  assert.deepEqual(app.mail.sent.map((m) => m.to).sort(), ["ada@myschool.test", "amina@myschool.test", "khan@myschool.test"]);
  assert.ok(app.mail.sent.every((m) => m.subject === "Starting soon: Fractions revision"));
 
  app.mail.reset();
  await app.tick(new Date("2026-11-02T09:30:00Z"));                    // the worker runs every half minute: no repeats
  assert.equal(app.mail.sent.length, 0);
});
 
test("a cancelled class, or one that has already started, gets no reminder", async () => {
  const classId = await app.classId(p.ada, "Grade 6A");
  const a = await as(p.ada, "POST", "/api/live-classes", { classId, title: "Cancelled one", startsAt: "2026-11-02T09:00:00Z", durationMinutes: 45 });
  await as(p.ada, "POST", "/api/live-classes/" + a.body.liveClass.id + "/cancel");
  await as(p.ada, "POST", "/api/live-classes", { classId, title: "Already running", startsAt: "2026-11-02T08:00:00Z", durationMinutes: 45 });
 
  app.mail.reset();
  const res = await app.tick(new Date("2026-11-02T08:10:00Z"));
  assert.equal(res.reminders.classes, 0);
});