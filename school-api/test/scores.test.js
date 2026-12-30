// Scores, the class broadsheet, and the report card
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startTestApp } from "../support/testApp.js";
 
let app;
let p;
let sixA;
let sixB;
let subjects; // [{ id, name }] in order: Maths, English, Science, Social Studies, Computer
 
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
  subjects = (await app.as(p.admin, "GET", "/api/subjects")).body.subjects;
});
 
const maths = () => subjects[0].id;
const science = () => subjects[2].id;
const byName = (res, name) => res.body.students.find((s) => s.name === name);
 
// ---------- the broadsheet ----------
test("the broadsheet ranks a class by average, with totals and grades", async () => {
  const res = await app.as(p.admin, "GET", "/api/classes/" + sixA + "/broadsheet");
  assert.equal(res.status, 200);
  assert.equal(res.body.classSize, 4);
  assert.deepEqual(res.body.subjects.map((s) => s.name), ["Maths", "English", "Science", "Social Studies", "Computer"]);
  assert.deepEqual(res.body.students.map((s) => [s.name, s.position]), [
    ["Sofia Rossi", 1], ["Amina Khan", 2], ["Daniel Brown", 3], ["Kwame Mensah", 4]
  ]);
  const sofia = res.body.students[0];
  assert.deepEqual(sofia.scores, [88, 92, 85, 79, 95]);
  assert.equal(sofia.total, 439);
  assert.equal(sofia.grade, "A");
  assert.equal(sofia.remark, "Excellent");
  assert.equal(sofia.complete, true);
});
 
test("positions are worked out inside each class, not across the school", async () => {
  const res = await app.as(p.admin, "GET", "/api/classes/" + sixB + "/broadsheet");
  assert.deepEqual(res.body.students.map((s) => [s.name, s.position]), [
    ["Lucas Silva", 1], ["Fatima Noor", 2], ["Mei Lin", 3], ["Oliver Smith", 4]
  ]);
  assert.equal(res.body.classSize, 4);
});
 
test("a teacher can open the broadsheet of their own class only", async () => {
  assert.equal((await app.as(p.ada, "GET", "/api/classes/" + sixA + "/broadsheet")).status, 200);
  assert.equal((await app.as(p.ada, "GET", "/api/classes/" + sixB + "/broadsheet")).status, 404);
  assert.equal((await app.as(p.tom, "GET", "/api/classes/" + sixB + "/broadsheet")).status, 200);
  assert.equal((await app.as(p.tom, "GET", "/api/classes/" + sixA + "/broadsheet")).status, 404);
});
 
test("an unknown term is a 400, and a term with nobody in it is an empty broadsheet", async () => {
  assert.equal((await app.as(p.admin, "GET", "/api/classes/" + sixA + "/broadsheet?termId=ghost")).status, 400);
  const t2 = await app.as(p.admin, "POST", "/api/terms", { name: "Second Term" });
  const res = await app.as(p.admin, "GET", "/api/classes/" + sixA + "/broadsheet?termId=" + t2.body.term.id);
  assert.deepEqual(res.body.students, []);
  assert.equal(res.body.classSize, 0);
});
 
// ---------- the score sheet ----------
test("the score sheet shows one subject for the whole class", async () => {
  const res = await app.as(p.ada, "GET", "/api/classes/" + sixA + "/sheet?subjectId=" + maths());
  assert.equal(res.status, 200);
  assert.equal(res.body.subject.name, "Maths");
  const values = Object.fromEntries(res.body.students.map((s) => [s.name, s.value]));
  assert.deepEqual(values, { "Amina Khan": 78, "Daniel Brown": 55, "Kwame Mensah": 42, "Sofia Rossi": 88 });
});
 
test("a teacher may only use the sheets of subjects they are assigned to", async () => {
  // Tom teaches 6B Maths and English, but not Science
  assert.equal((await app.as(p.tom, "GET", "/api/classes/" + sixB + "/sheet?subjectId=" + maths())).status, 200);
  const denied = await app.as(p.tom, "GET", "/api/classes/" + sixB + "/sheet?subjectId=" + science());
  assert.equal(denied.status, 403);
  const put = await app.as(p.tom, "PUT", "/api/classes/" + sixB + "/sheet", {
    subjectId: science(), scores: [{ studentId: "s5", value: 100 }]
  });
  assert.equal(put.status, 403);
  // the administrator may enter any subject
  const admin = await app.as(p.admin, "PUT", "/api/classes/" + sixB + "/sheet", {
    subjectId: science(), scores: [{ studentId: "s5", value: 100 }]
  });
  assert.equal(admin.status, 200);
});
 
test("saving sheets changes the broadsheet and the ranking", async () => {
  // Kwame (last in the class) scores 100 in Maths and in English
  const english = subjects[1].id;
  for (const subjectId of [maths(), english]) {
    const res = await app.as(p.ada, "PUT", "/api/classes/" + sixA + "/sheet", {
      subjectId, scores: [{ studentId: "s4", value: 100 }]
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.students.find((s) => s.name === "Kwame Mensah").value, 100);
  }
 
  const board = await app.as(p.ada, "GET", "/api/classes/" + sixA + "/broadsheet");
  const kwame = byName(board, "Kwame Mensah");
  assert.deepEqual(kwame.scores, [100, 100, 50, 45, 60]);
  assert.equal(kwame.total, 355);
  assert.equal(kwame.position, 3); // overtook Daniel
  assert.equal(byName(board, "Daniel Brown").position, 4);
  assert.equal(byName(board, "Amina Khan").position, 2);
});
 
test("clearing a score leaves it empty, and the average stays fair", async () => {
  // Remove Sofia's Maths score. Her average is now over four subjects.
  await app.as(p.ada, "PUT", "/api/classes/" + sixA + "/sheet", {
    subjectId: maths(), scores: [{ studentId: "s3", value: null }]
  });
  const board = await app.as(p.ada, "GET", "/api/classes/" + sixA + "/broadsheet");
  const sofia = byName(board, "Sofia Rossi");
  assert.deepEqual(sofia.scores, [null, 92, 85, 79, 95]);
  assert.equal(sofia.complete, false);
  assert.equal(sofia.total, 351);
  assert.equal(sofia.average, 351 / 4);
  assert.equal(sofia.position, 1); // 87.75 is still the best average
});
 
test("a bad score sheet is refused and nothing is saved", async () => {
  const send = (scores, extra = {}) =>
    app.as(p.ada, "PUT", "/api/classes/" + sixA + "/sheet", { subjectId: maths(), scores, ...extra });
 
  const bad = [
    [],
    "not a list",
    [{ studentId: "s1", value: 101 }],
    [{ studentId: "s1", value: -1 }],
    [{ studentId: "s1", value: 3.5 }],
    [{ studentId: "s1", value: "90" }],
    [{ studentId: "s1" }],
    [{ studentId: "s5", value: 50 }],                       // a Grade 6B student
    [{ studentId: "ghost", value: 50 }],
    [{ studentId: "s1", value: 50 }, { studentId: "s1", value: 60 }]
  ];
  for (const scores of bad) {
    assert.equal((await send(scores)).status, 400, JSON.stringify(scores));
  }
  assert.equal((await send([{ studentId: "s1", value: 50 }], { subjectId: "ghost" })).status, 400);
 
  // nothing changed, not even the valid entry that sat next to an invalid one
  const mixed = await send([{ studentId: "s1", value: 11 }, { studentId: "s2", value: 999 }]);
  assert.equal(mixed.status, 400);
  const sheet = await app.as(p.ada, "GET", "/api/classes/" + sixA + "/sheet?subjectId=" + maths());
  assert.equal(sheet.body.students.find((s) => s.studentId === "s1").value, 78);
});
 
test("teachers may only enter scores in the current term", async () => {
  const t2 = await app.as(p.admin, "POST", "/api/terms", { name: "Second Term" });
  await app.as(p.admin, "POST", "/api/classes/" + sixA + "/students", { studentId: "s1", termId: t2.body.term.id });
  const body = { subjectId: maths(), termId: t2.body.term.id, scores: [{ studentId: "s1", value: 66 }] };
 
  assert.equal((await app.as(p.ada, "PUT", "/api/classes/" + sixA + "/sheet", body)).status, 403);
  assert.equal((await app.as(p.admin, "PUT", "/api/classes/" + sixA + "/sheet", body)).status, 200);
  // once the second term is current, teachers can enter it too
  await app.as(p.admin, "POST", "/api/terms/" + t2.body.term.id + "/current");
  assert.equal((await app.as(p.ada, "PUT", "/api/classes/" + sixA + "/sheet", { ...body, termId: undefined })).status, 200);
});
 
// ---------- the report card ----------
test("the report card shows scores, grade, position in the CLASS, and the class size", async () => {
  const res = await app.as(p.admin, "GET", "/api/students/s1/report");
  assert.equal(res.status, 200);
  const r = res.body.report;
  assert.equal(r.school, "My School");
  assert.equal(r.term.name, "First Term");
  assert.equal(r.class.name, "Grade 6A");
  assert.equal(r.student.name, "Amina Khan");
  assert.deepEqual(r.subjects.map((s) => s.name), ["Maths", "English", "Science", "Social Studies", "Computer"]);
  assert.deepEqual(r.scores, [78, 65, 82, 70, 90]);
  assert.equal(r.total, 385);
  assert.equal(r.average, 77);
  assert.equal(r.grade, "A");
  assert.equal(r.position, 2);
  assert.equal(r.classSize, 4);
  assert.equal(r.complete, true);
});
 
test("who may open a report card: administrators, the class's teacher, the parent, the student", async () => {
  for (const cookie of [p.admin, p.ada, p.parent, p.student]) {
    assert.equal((await app.as(cookie, "GET", "/api/students/s1/report")).status, 200);
  }
  // Tom teaches Grade 6B, not Amina's class
  assert.equal((await app.as(p.tom, "GET", "/api/students/s1/report")).status, 404);
});
 
test("a report that you may not open looks exactly like one that does not exist", async () => {
  const notYours = await app.as(p.parent, "GET", "/api/students/s2/report"); // a different child
  const ghost = await app.as(p.parent, "GET", "/api/students/no-such-student/report");
  assert.equal(notYours.status, 404);
  assert.deepEqual(notYours.body, ghost.body);
 
  const studentTwo = await app.as(p.student, "GET", "/api/students/s3/report"); // another pupil
  assert.equal(studentTwo.status, 404);
});
 
test("a student who is not in a class has a report with no position", async () => {
  const made = await app.as(p.admin, "POST", "/api/students", { name: "Newcomer" });
  const res = await app.as(p.admin, "GET", "/api/students/" + made.body.student.id + "/report");
  assert.equal(res.status, 200);
  assert.equal(res.body.report.class, null);
  assert.equal(res.body.report.position, null);
  assert.equal(res.body.report.classSize, null);
  assert.deepEqual(res.body.report.scores, [null, null, null, null, null]);
  assert.equal(res.body.report.grade, "F");
  assert.equal(res.body.report.remark, "");
});
 
test("a report shows an incomplete record honestly", async () => {
  await app.as(p.ada, "PUT", "/api/classes/" + sixA + "/sheet", {
    subjectId: science(), scores: [{ studentId: "s1", value: null }]
  });
  const r = (await app.as(p.parent, "GET", "/api/students/s1/report")).body.report;
  assert.deepEqual(r.scores, [78, 65, null, 70, 90]);
  assert.equal(r.complete, false);
  assert.equal(r.total, 303);
  assert.equal(r.average, 303 / 4);
});
 
test("an earlier term keeps its own scores and class", async () => {
  const t2 = await app.as(p.admin, "POST", "/api/terms", { name: "Second Term" });
  await app.as(p.admin, "POST", "/api/terms/" + t2.body.term.id + "/current");
  await app.as(p.admin, "POST", "/api/classes/" + sixB + "/students", { studentId: "s1" }); // moved up
  await app.as(p.admin, "PUT", "/api/classes/" + sixB + "/sheet", {
    subjectId: maths(), scores: [{ studentId: "s1", value: 99 }]
  });
 
  const now = (await app.as(p.parent, "GET", "/api/students/s1/report")).body.report;
  assert.equal(now.term.name, "Second Term");
  assert.equal(now.class.name, "Grade 6B");
  assert.deepEqual(now.scores, [99, null, null, null, null]);
 
  const first = await app.as(p.parent, "GET", "/api/students/s1/report?termId=" + (await termId("First Term")));
  assert.equal(first.body.report.class.name, "Grade 6A");
  assert.deepEqual(first.body.report.scores, [78, 65, 82, 70, 90]);
});
 
async function termId(name) {
  const res = await app.as(p.admin, "GET", "/api/terms");
  return res.body.terms.find((t) => t.name === name).id;
}