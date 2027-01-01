// Two schools: messages, live classes and settings never cross, and the database agrees.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { deleteSchool } from "../src/db/schools.js";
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
  await app.reset({ hilltop: true, fees: true });
  p = await app.demoPeople({ hilltop: true });
});
 
const as = (...args) => app.as(...args);
const one = async (sql, params = []) => (await app.pool.query(sql, params)).rows[0];
 
test("each school's reminders go to its own parents, in its own currency", async () => {
  const b = await as(p.bAdmin, "POST", "/api/fees/reminders", {});
  assert.deepEqual(b.body, { students: 4, recipients: 1, queued: 1, duplicates: 0, notSubscribed: 0 });
  await app.tick();
  assert.equal(app.mail.sent.length, 1);
  assert.equal(app.mail.sent[0].to, "ali@hilltop.test");
  assert.match(app.mail.sent[0].body, /£1,000\.00/);
  assert.match(app.mail.sent[0].body, /Hilltop Academy/);
  assert.doesNotMatch(app.mail.sent[0].body, /My School/);
 
  const a = await as(p.admin, "POST", "/api/fees/reminders", {});
  assert.equal(a.body.recipients, 1);
  await app.tick();
  assert.equal(app.mail.sent.at(-1).to, "khan@myschool.test");
  assert.match(app.mail.sent.at(-1).body, /\$850\.00/);
});
 
test("a notice emailed in one school never reaches the other", async () => {
  await as(p.bAdmin, "POST", "/api/announcements", { title: "Hilltop only", body: "Hello", audience: "everyone", sendEmail: true });
  await app.tick();
  assert.ok(app.mail.sent.length > 0);
  assert.ok(app.mail.sent.every((m) => m.to.endsWith("@hilltop.test")));
});
 
test("live classes belong to one school", async () => {
  const grade5 = await app.classId(p.bAdmin, "Grade 5");
  const made = await as(p.bTeacher, "POST", "/api/live-classes", { classId: grade5, title: "Hilltop lesson", startsAt: "2026-11-02T09:00:00Z", durationMinutes: 30 });
  assert.equal(made.status, 201);
  app.clock.set("2026-11-02T09:05:00Z");
 
  assert.equal((await as(p.bParent, "GET", "/api/live-classes")).body.liveClasses.length, 1);
  for (const cookie of [p.admin, p.ada, p.parent, p.student]) {
    assert.equal((await as(cookie, "GET", "/api/live-classes")).body.liveClasses.length, 0);
    assert.equal((await as(cookie, "GET", "/api/live-classes/" + made.body.liveClass.id + "/join")).status, 404);
  }
  assert.equal((await as(p.bParent, "GET", "/api/live-classes/" + made.body.liveClass.id + "/join")).status, 200);
 
  const classA = await app.classId(p.admin, "Grade 6A");
  assert.equal((await as(p.bAdmin, "POST", "/api/live-classes", { classId: classA, title: "x", startsAt: "2026-11-02T10:00:00Z", durationMinutes: 30 })).status, 404);
});
 
test("the database refuses message records that mix two schools", async () => {
  const [a, b] = [(await one("SELECT id FROM schools WHERE slug = 'my-school'")).id, (await one("SELECT id FROM schools WHERE slug = 'hilltop'")).id];
  const khan = (await one("SELECT id FROM users WHERE email = 'khan@myschool.test'")).id;
  const aliId = (await one("SELECT id FROM users WHERE email = 'ali@hilltop.test'")).id;
  const classA = (await one("SELECT id FROM classes WHERE school_id = $1 LIMIT 1", [a])).id;
  const refuses = (sql, params) => assert.rejects(() => app.pool.query(sql, params));
  const note = (cols, vals) => "INSERT INTO notifications (school_id, user_id, channel, kind, to_address, body, status, next_attempt_at, dedupe_key" + cols + ") VALUES ($1, $2, " + vals;
 
  await refuses(note("", "'email', 'k', 'a@b.co', 'x', 'queued', '2026-01-01T00:00:00Z', 'd1')"), [a, aliId]);  // a user from the other school
  await refuses(note("", "'pigeon', 'k', 'a@b.co', 'x', 'queued', '2026-01-01T00:00:00Z', 'd2')"), [a, khan]);   // unknown channel
  await refuses(note("", "'email', 'k', 'a@b.co', 'x', 'lost', '2026-01-01T00:00:00Z', 'd3')"), [a, khan]);      // unknown status
  await refuses(note("", "'email', 'k', 'a@b.co', '   ', 'queued', '2026-01-01T00:00:00Z', 'd4')"), [a, khan]); // an empty message
  await app.pool.query(note("", "'email', 'k', 'a@b.co', 'x', 'queued', '2026-01-01T00:00:00Z', 'same')"), [a, khan]);
  await refuses(note("", "'email', 'k', 'a@b.co', 'x', 'queued', '2026-01-01T00:00:00Z', 'same')"), [a, khan]); // the same message twice
  await app.pool.query(note("", "'sms', 'k', '+14155550123', 'x', 'queued', '2026-01-01T00:00:00Z', 'same')"), [a, khan]); // a different channel is fine
 
  await refuses("INSERT INTO notification_prefs (school_id, user_id, channel, enabled) VALUES ($1, $2, 'email', $3)", [a, aliId, false]);
  await refuses("INSERT INTO notification_prefs (school_id, user_id, channel, enabled) VALUES ($1, $2, 'fax', $3)", [a, khan, false]);
 
  const live = (extra) => "INSERT INTO live_classes (school_id, class_id, teacher_id, title, starts_at, duration_minutes, room_id" + extra;
  const ada = (await one("SELECT id FROM users WHERE email = 'ada@myschool.test'")).id;
  const tess = (await one("SELECT id FROM users WHERE email = 'tess@hilltop.test'")).id;
  await refuses(live(") VALUES ($1, $2, $3, 'T', '2026-11-02T09:00:00Z', 4, 'r1')"), [a, classA, ada]);        // too short
  await refuses(live(") VALUES ($1, $2, $3, 'T', '2026-11-02T09:00:00Z', 241, 'r2')"), [a, classA, ada]);      // too long
  await refuses(live(") VALUES ($1, $2, $3, '  ', '2026-11-02T09:00:00Z', 30, 'r3')"), [a, classA, ada]);      // no title
  await refuses(live(") VALUES ($1, $2, $3, 'T', '2026-11-02T09:00:00Z', 30, 'r4')"), [b, classA, tess]);      // another school's class
  await refuses(live(") VALUES ($1, $2, $3, 'T', '2026-11-02T09:00:00Z', 30, 'r5')"), [a, classA, tess]);      // another school's teacher
  await refuses(live(", status) VALUES ($1, $2, $3, 'T', '2026-11-02T09:00:00Z', 30, 'r6', 'paused')"), [a, classA, ada]);
  await app.pool.query(live(") VALUES ($1, $2, $3, 'T', '2026-11-02T09:00:00Z', 30, 'room-1')"), [a, classA, ada]);
  await refuses(live(") VALUES ($1, $2, $3, 'T', '2026-11-02T10:00:00Z', 30, 'room-1')"), [a, classA, ada]); // room names are unique
});
 
test("deleting a school removes its messages, choices and live classes, and only those", async () => {
  await as(p.bAdmin, "POST", "/api/fees/reminders", {});
  await as(p.admin, "POST", "/api/fees/reminders", {});
  await as(p.bParent, "PUT", "/api/notifications/me", { emailEnabled: false });
  await as(p.parent, "PUT", "/api/notifications/me", { emailEnabled: false });
  const grade5 = await app.classId(p.bAdmin, "Grade 5");
  await as(p.bTeacher, "POST", "/api/live-classes", { classId: grade5, title: "L", startsAt: "2026-11-02T09:00:00Z", durationMinutes: 30 });
  const sixA = await app.classId(p.admin, "Grade 6A");
  await as(p.ada, "POST", "/api/live-classes", { classId: sixA, title: "L", startsAt: "2026-11-02T09:00:00Z", durationMinutes: 30 });
 
  const idOf = async (slug) => (await one("SELECT id FROM schools WHERE slug = $1", [slug])).id;
  const [a, b] = [await idOf("my-school"), await idOf("hilltop")];
  const tables = ["notifications", "notification_prefs", "live_classes"];
  const count = async (table, id) => Number((await one("SELECT COUNT(*) AS n FROM " + table + " WHERE school_id = $1", [id])).n);
 
  const beforeA = {};
  for (const t of tables) {
    beforeA[t] = await count(t, a);
    assert.ok((await count(t, b)) > 0, t + " should have rows before");
  }
  assert.equal(await deleteSchool(app.pool, "hilltop"), true);
  for (const t of tables) {
    assert.equal(await count(t, b), 0, t + " should be empty after");
    assert.equal(await count(t, a), beforeA[t], t + " of the other school must not change");
  }
});