// Live classes: who can schedule, who can see, and who can join, and when.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startTestApp } from "../support/testApp.js";
 
let app;
let p;
let sixA;
let sixB;
 
before(async () => {
  app = await startTestApp();
});
 
after(async () => {
  await app.stop();
});
 
beforeEach(async () => {
  await app.reset({ hilltop: true });
  p = await app.demoPeople({ hilltop: true });
  sixA = await app.classId(p.admin, "Grade 6A");
  sixB = await app.classId(p.admin, "Grade 6B");
});
 
const as = (...args) => app.as(...args);
const at = (text) => app.clock.set(new Date(text));
const schedule = (cookie, body = {}) =>
  as(cookie, "POST", "/api/live-classes", { classId: sixA, title: "Fractions", startsAt: "2026-11-02T09:00:00Z", durationMinutes: 45, ...body });
const join = (cookie, id) => as(cookie, "GET", "/api/live-classes/" + id + "/join");
 
async function parentOfSixB() {
  const made = await as(p.admin, "POST", "/api/users", { name: "Parent B", email: "pb@myschool.test", role: "parent", password: "Temporary-Pass-123", studentId: "s5" });
  assert.equal(made.status, 201);
  const cookie = await app.login("pb@myschool.test", "Temporary-Pass-123");
  await app.call("POST", "/api/auth/change-password", { cookie, body: { currentPassword: "Temporary-Pass-123", newPassword: "Another-long-secret-1" } });
  return cookie;
}
 
test("a teacher schedules a live class for their own class, and the room id stays secret", async () => {
  const res = await schedule(p.ada);
  assert.equal(res.status, 201);
  const live = res.body.liveClass;
  assert.deepEqual(
    { title: live.title, className: live.className, teacherName: live.teacherName, startsAt: live.startsAt, durationMinutes: live.durationMinutes, status: live.status },
    { title: "Fractions", className: "Grade 6A", teacherName: "Ada Teacher", startsAt: "2026-11-02T09:00:00.000Z", durationMinutes: 45, status: "scheduled" }
  );
  assert.doesNotMatch(JSON.stringify(res.body), /school-/);                 // no room id in the answer
  const list = await as(p.ada, "GET", "/api/live-classes");
  assert.doesNotMatch(JSON.stringify(list.body), /school-/);                // nor in any list
  const stored = (await app.pool.query("SELECT room_id FROM live_classes")).rows[0].room_id;
  assert.match(stored, /^school-[A-Za-z0-9_-]{24}$/);                       // 18 random bytes
});
 
test("a time given with a zone is stored as the same moment in UTC", async () => {
  const res = await schedule(p.ada, { startsAt: "2026-11-02T10:00:00+01:00" });
  assert.equal(res.body.liveClass.startsAt, "2026-11-02T09:00:00.000Z");
});
 
test("who may schedule: a teacher only for their own classes, an administrator for any, nobody else", async () => {
  assert.equal((await schedule(p.ada, { classId: sixB })).status, 404);     // Tom's class
  assert.equal((await schedule(p.tom)).status, 404);                        // Ada's class
  assert.equal((await schedule(p.tom, { classId: sixB })).status, 201);
  assert.equal((await schedule(p.admin, { classId: sixB, title: "Admin one" })).status, 201);
  assert.equal((await schedule(p.parent)).status, 403);
  assert.equal((await schedule(p.student)).status, 403);
  assert.equal((await schedule(p.bTeacher)).status, 404);                   // another school's teacher, this school's class
});
 
test("a live class is checked", async () => {
  const bad = [
    { title: "" }, { title: "  " }, { title: "x".repeat(101) }, { title: 5 },
    { startsAt: undefined }, { startsAt: "tomorrow" }, { startsAt: "2026-11-02" }, { startsAt: 1793610000000 },
    { startsAt: "2026-11-02T07:00:00Z" },                       // an hour ago
    { startsAt: "2028-01-01T09:00:00Z" },                       // too far away
    { durationMinutes: 4 }, { durationMinutes: 241 }, { durationMinutes: 30.5 }, { durationMinutes: "30" }, { durationMinutes: undefined },
    { classId: undefined }, { classId: "ghost" }
  ];
  for (const change of bad) {
    const res = await schedule(p.ada, change);
    assert.ok([400, 404].includes(res.status), JSON.stringify(change) + " gave " + res.status);
  }
  assert.equal(Number((await app.pool.query("SELECT COUNT(*) AS n FROM live_classes")).rows[0].n), 0);
  assert.equal((await schedule(p.ada, { startsAt: "2026-11-02T07:56:00Z" })).status, 201); // 4 minutes ago is still fine
});
 
test("who can see a live class: its class's teacher, parents and students, and administrators", async () => {
  await schedule(p.ada);
  const count = async (cookie) => (await as(cookie, "GET", "/api/live-classes")).body.liveClasses.length;
 
  assert.equal(await count(p.ada), 1);
  assert.equal(await count(p.admin), 1);
  assert.equal(await count(p.parent), 1);       // Amina is in Grade 6A
  assert.equal(await count(p.student), 1);
  assert.equal(await count(p.tom), 0);          // teaches 6B
  assert.equal(await count(await parentOfSixB()), 0);
  assert.equal(await count(p.bAdmin), 0);       // another school
  assert.equal(await count(p.bParent), 0);
});
 
test("the room opens 15 minutes before for families, and an hour before for teachers", async () => {
  const live = (await schedule(p.ada)).body.liveClass;            // 09:00 to 09:45
  const canJoin = async (cookie) => (await as(cookie, "GET", "/api/live-classes")).body.liveClasses[0].canJoinNow;
 
  at("2026-11-02T07:59:00Z");
  assert.equal((await join(p.ada, live.id)).status, 409);          // 61 minutes early: too soon even for the teacher
  assert.match((await join(p.ada, live.id)).body.error, /not opened yet/);
 
  at("2026-11-02T08:00:00Z");
  assert.equal((await join(p.ada, live.id)).status, 200);          // exactly 60 minutes early: the teacher may set up
  assert.equal((await join(p.admin, live.id)).status, 200);
  assert.equal((await join(p.parent, live.id)).status, 409);       // families wait
 
  at("2026-11-02T08:44:00Z");
  assert.equal((await join(p.parent, live.id)).status, 409);
  assert.equal(await canJoin(p.parent), false);
 
  at("2026-11-02T08:45:00Z");
  const family = await join(p.parent, live.id);
  assert.equal(family.status, 200);
  assert.equal(await canJoin(p.parent), true);
  assert.equal((await join(p.student, live.id)).status, 200);
});
 
test("the join link is for that person, in that room, and nowhere else", async () => {
  const live = (await schedule(p.ada)).body.liveClass;
  at("2026-11-02T09:10:00Z");
  const res = await join(p.parent, live.id);
  const stored = (await app.pool.query("SELECT room_id FROM live_classes WHERE id = $1", [live.id])).rows[0].room_id;
 
  assert.ok(res.body.url.startsWith("https://video.example.test/" + stored + "#userInfo.displayName="));
  assert.equal(decodeURIComponent(res.body.url.split("displayName=")[1]), '"Mrs Khan"');
 
  const second = (await schedule(p.ada, { title: "Another", startsAt: "2026-11-02T09:05:00Z" })).body.liveClass;
  const other = await join(p.parent, second.id);
  assert.notEqual(other.body.url.split("#")[0], res.body.url.split("#")[0]); // every class has its own room
});
 
test("the room closes 15 minutes after the end, and then the class disappears from the list", async () => {
  const live = (await schedule(p.ada)).body.liveClass;            // ends 09:45
  at("2026-11-02T10:00:00Z");
  assert.equal((await join(p.parent, live.id)).status, 200);
  assert.equal((await as(p.parent, "GET", "/api/live-classes")).body.liveClasses.length, 1);
 
  at("2026-11-02T10:01:00Z");
  const late = await join(p.parent, live.id);
  assert.equal(late.status, 409);
  assert.match(late.body.error, /ended/);
  assert.equal((await as(p.parent, "GET", "/api/live-classes")).body.liveClasses.length, 0);
});
 
test("nobody outside the class can get a link, even knowing the id", async () => {
  const live = (await schedule(p.ada)).body.liveClass;
  at("2026-11-02T09:10:00Z");
  const ghost = await join(p.parent, "no-such-id");
  for (const cookie of [p.tom, await parentOfSixB(), p.bAdmin, p.bParent, p.bTeacher]) {
    const res = await join(cookie, live.id);
    assert.equal(res.status, 404);
    assert.deepEqual(res.body, ghost.body);
  }
});
 
test("cancelling: the teacher who scheduled it or an administrator, once", async () => {
  const live = (await schedule(p.ada)).body.liveClass;
  at("2026-11-02T09:10:00Z");
 
  assert.equal((await as(p.parent, "POST", "/api/live-classes/" + live.id + "/cancel")).status, 403);
  assert.equal((await as(p.tom, "POST", "/api/live-classes/" + live.id + "/cancel")).status, 404);
  assert.equal((await as(p.ada, "POST", "/api/live-classes/" + live.id + "/cancel")).status, 200);
  assert.equal((await as(p.ada, "POST", "/api/live-classes/" + live.id + "/cancel")).status, 409);
 
  assert.equal((await join(p.parent, live.id)).status, 409);
  assert.match((await join(p.parent, live.id)).body.error, /cancelled/);
  const seen = (await as(p.parent, "GET", "/api/live-classes")).body.liveClasses[0];
  assert.deepEqual([seen.status, seen.canJoinNow], ["cancelled", false]);
});
 
test("another teacher of the class can see it but not cancel it. An administrator can", async () => {
  const live = (await schedule(p.ada)).body.liveClass;
  const subject = (await as(p.admin, "GET", "/api/subjects")).body.subjects[0].id;
  const made = await as(p.admin, "POST", "/api/users", { name: "Third Teacher", email: "third@myschool.test", role: "teacher", password: "Temporary-Pass-123" });
  await as(p.admin, "POST", "/api/classes/" + sixA + "/teachers", { teacherId: made.body.user.id, subjectId: subject });
  const cookie = await app.login("third@myschool.test", "Temporary-Pass-123");
  await app.call("POST", "/api/auth/change-password", { cookie, body: { currentPassword: "Temporary-Pass-123", newPassword: "Another-long-secret-1" } });
 
  assert.equal((await as(cookie, "GET", "/api/live-classes")).body.liveClasses.length, 1);
  assert.equal((await as(cookie, "POST", "/api/live-classes/" + live.id + "/cancel")).status, 403);
  assert.equal((await as(p.admin, "POST", "/api/live-classes/" + live.id + "/cancel")).status, 200);
});
 
test("all of it needs a signed-in person", async () => {
  const live = (await schedule(p.ada)).body.liveClass;
  for (const [method, path] of [["GET", "/api/live-classes"], ["POST", "/api/live-classes"], ["GET", "/api/live-classes/" + live.id + "/join"], ["POST", "/api/live-classes/" + live.id + "/cancel"]]) {
    assert.equal((await app.call(method, path, { body: method === "POST" ? {} : undefined })).status, 401, path);
  }
});
 
test("deleting a class removes its live classes", async () => {
  await schedule(p.ada);
  const empty = await as(p.admin, "POST", "/api/classes", { name: "Grade 9Z" });
  await schedule(p.admin, { classId: empty.body.class.id, title: "Empty class lesson" });
  assert.equal((await as(p.admin, "DELETE", "/api/classes/" + empty.body.class.id)).status, 204);
  assert.equal(Number((await app.pool.query("SELECT COUNT(*) AS n FROM live_classes")).rows[0].n), 1);
});