// The class register, and how it appears on the report card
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
  await app.reset();
  p = await app.demoPeople();
  sixA = await app.classId(p.admin, "Grade 6A");
  sixB = await app.classId(p.admin, "Grade 6B");
});
 
const DAY = "2026-02-10";
const register = (cookie, classId, date = DAY) =>
  app.as(cookie, "GET", "/api/classes/" + classId + "/attendance?date=" + date);
const mark = (cookie, classId, marks, date = DAY) =>
  app.as(cookie, "PUT", "/api/classes/" + classId + "/attendance", { date, marks });
 
test("a new day's register lists every pupil with no mark yet", async () => {
  const res = await register(p.ada, sixA);
  assert.equal(res.status, 200);
  assert.equal(res.body.date, DAY);
  assert.deepEqual(res.body.students.map((s) => s.name), ["Amina Khan", "Daniel Brown", "Kwame Mensah", "Sofia Rossi"]);
  assert.ok(res.body.students.every((s) => s.status === null));
});
 
test("taking the register saves each pupil's mark, and the teacher who took it", async () => {
  const res = await mark(p.ada, sixA, [
    { studentId: "s1", status: "present" },
    { studentId: "s2", status: "absent" },
    { studentId: "s3", status: "late" },
    { studentId: "s4", status: "excused" }
  ]);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.students.map((s) => s.status), ["present", "absent", "excused", "late"]); // by name
 
  const adaId = (await app.as(p.admin, "GET", "/api/users")).body.users.find((u) => u.email === "ada@myschool.test").id;
  const saved = await app.pool.query("SELECT DISTINCT marked_by FROM attendance");
  assert.deepEqual(saved.rows.map((r) => r.marked_by), [adaId]);
});
 
test("correcting a mark replaces it: one mark per pupil per day", async () => {
  await mark(p.ada, sixA, [{ studentId: "s2", status: "absent" }]);
  await mark(p.ada, sixA, [{ studentId: "s2", status: "late" }]);
  const rows = await app.pool.query("SELECT status FROM attendance WHERE student_id = 's2'");
  assert.deepEqual(rows.rows.map((r) => r.status), ["late"]);
  // a different day is a different mark
  await mark(p.ada, sixA, [{ studentId: "s2", status: "present" }], "2026-02-11");
  assert.equal(Number((await app.pool.query("SELECT COUNT(*) AS n FROM attendance WHERE student_id = 's2'")).rows[0].n), 2);
});
 
test("a bad register is refused, and nothing is saved", async () => {
  const bad = [
    { date: "10 Feb 2026" },
    { date: "2026-02-31" },
    { date: "2999-01-01" },                    // the future
    { date: DAY, marks: [] },
    { date: DAY, marks: [{ studentId: "s1", status: "sleeping" }] },
    { date: DAY, marks: [{ studentId: "s5", status: "present" }] },   // a Grade 6B pupil
    { date: DAY, marks: [{ studentId: "ghost", status: "present" }] },
    { date: DAY, marks: [{ studentId: "s1", status: "present" }, { studentId: "s1", status: "absent" }] },
    { date: DAY, marks: [{ studentId: "s1", status: "present" }, { studentId: "s2", status: "nope" }] }
  ];
  for (const body of bad) {
    const res = await app.as(p.ada, "PUT", "/api/classes/" + sixA + "/attendance", { marks: [{ studentId: "s1", status: "present" }], ...body });
    assert.equal(res.status, 400, JSON.stringify(body));
  }
  assert.equal(Number((await app.pool.query("SELECT COUNT(*) AS n FROM attendance")).rows[0].n), 0);
  assert.equal((await register(p.ada, sixA, "not-a-date")).status, 400);
});
 
test("a teacher can take the register only for their own class", async () => {
  assert.equal((await register(p.tom, sixA)).status, 404);
  assert.equal((await mark(p.tom, sixA, [{ studentId: "s1", status: "present" }])).status, 404);
  assert.equal((await mark(p.tom, sixB, [{ studentId: "s5", status: "present" }])).status, 200);
  // any subject will do: Tom only teaches Maths and English, but may take the register
  assert.equal((await register(p.admin, sixB)).status, 200);
});
 
test("parents and students cannot use the register at all", async () => {
  for (const cookie of [p.parent, p.student]) {
    assert.equal((await register(cookie, sixA)).status, 403);
    assert.equal((await mark(cookie, sixA, [{ studentId: "s1", status: "present" }])).status, 403);
  }
});
 
test("the report card counts the marks", async () => {
  await mark(p.ada, sixA, [{ studentId: "s1", status: "present" }], "2026-02-10");
  await mark(p.ada, sixA, [{ studentId: "s1", status: "present" }], "2026-02-11");
  await mark(p.ada, sixA, [{ studentId: "s1", status: "late" }], "2026-02-12");
  await mark(p.ada, sixA, [{ studentId: "s1", status: "absent" }], "2026-02-13");
 
  const r = (await app.as(p.parent, "GET", "/api/students/s1/report")).body.report;
  assert.deepEqual(r.attendance, { present: 2, absent: 1, late: 1, excused: 0, total: 4 });
});
 
test("when a term has dates, only the days inside it are counted", async () => {
  await app.pool.query("UPDATE terms SET start_date = '2026-01-05', end_date = '2026-03-27'");
  await mark(p.ada, sixA, [{ studentId: "s1", status: "present" }], "2026-02-10"); // inside
  await mark(p.ada, sixA, [{ studentId: "s1", status: "absent" }], "2025-12-01");  // before the term
  await mark(p.ada, sixA, [{ studentId: "s1", status: "absent" }], "2026-04-20");  // after the term
 
  const r = (await app.as(p.parent, "GET", "/api/students/s1/report")).body.report;
  assert.equal(r.term.startDate, "2026-01-05");
  assert.deepEqual(r.attendance, { present: 1, absent: 0, late: 0, excused: 0, total: 1 });
});
 
test("deleting a student removes their attendance too", async () => {
  await mark(p.ada, sixA, [{ studentId: "s2", status: "present" }]);
  await app.as(p.admin, "DELETE", "/api/students/s2");
  assert.equal(Number((await app.pool.query("SELECT COUNT(*) AS n FROM attendance WHERE student_id = 's2'")).rows[0].n), 0);
});