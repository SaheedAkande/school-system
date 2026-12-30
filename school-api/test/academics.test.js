// Subjects, terms, classes, who is in which class, and who teaches what
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startTestApp } from "../support/testApp.js";
 
let app;
let p; // the signed-in people
 
before(async () => {
  app = await startTestApp();
});
 
after(async () => {
  await app.stop();
});
 
beforeEach(async () => {
  await app.reset();
  p = await app.demoPeople();
});
 
const names = (list) => list.map((x) => x.name);
 
// ---------- subjects ----------
test("subjects: every signed-in person can read the school's list, in order", async () => {
  for (const cookie of [p.admin, p.ada, p.parent, p.student]) {
    const res = await app.as(cookie, "GET", "/api/subjects");
    assert.equal(res.status, 200);
    assert.deepEqual(names(res.body.subjects), ["Maths", "English", "Science", "Social Studies", "Computer"]);
  }
});
 
test("subjects: an administrator can add, rename and delete an unused subject", async () => {
  const added = await app.as(p.admin, "POST", "/api/subjects", { name: "  Art " });
  assert.equal(added.status, 201);
  assert.equal(added.body.subject.name, "Art");
 
  const list = await app.as(p.admin, "GET", "/api/subjects");
  assert.equal(list.body.subjects.at(-1).name, "Art"); // added at the end
 
  const renamed = await app.as(p.admin, "PUT", "/api/subjects/" + added.body.subject.id, { name: "Fine Art" });
  assert.equal(renamed.status, 200);
  assert.equal((await app.as(p.admin, "DELETE", "/api/subjects/" + added.body.subject.id)).status, 204);
  assert.equal((await app.as(p.admin, "GET", "/api/subjects")).body.subjects.length, 5);
});
 
test("subjects: names are checked, and may not repeat (any letter case)", async () => {
  for (const body of [{}, { name: "" }, { name: "  " }, { name: 5 }, { name: "x".repeat(51) }]) {
    assert.equal((await app.as(p.admin, "POST", "/api/subjects", body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await app.as(p.admin, "POST", "/api/subjects", { name: "MATHS" })).status, 409);
});
 
test("subjects: one that already has scores cannot be deleted", async () => {
  const list = await app.as(p.admin, "GET", "/api/subjects");
  const maths = list.body.subjects[0];
  const res = await app.as(p.admin, "DELETE", "/api/subjects/" + maths.id);
  assert.equal(res.status, 409);
  assert.equal((await app.as(p.admin, "DELETE", "/api/subjects/nope")).status, 404);
});
 
// ---------- terms ----------
test("terms: there is one current term, and an administrator can add another", async () => {
  const first = await app.as(p.parent, "GET", "/api/terms");
  assert.equal(first.body.terms.length, 1);
  assert.equal(first.body.terms[0].isCurrent, true);
 
  const added = await app.as(p.admin, "POST", "/api/terms", {
    name: "Second Term", startDate: "2027-01-10", endDate: "2027-04-02"
  });
  assert.equal(added.status, 201);
  assert.equal(added.body.term.isCurrent, false);
  assert.equal(added.body.term.startDate, "2027-01-10"); // plain text, never shifted by a time zone
});
 
test("terms: dates are checked", async () => {
  const bad = [
    { name: "T", startDate: "10/01/2027", endDate: "2027-04-02" },
    { name: "T", startDate: "2027-02-31", endDate: "2027-04-02" },
    { name: "T", startDate: "2027-05-01", endDate: "2027-04-02" },
    { name: "T", startDate: "2027-01-10" },
    { name: "" },
    {}
  ];
  for (const body of bad) {
    assert.equal((await app.as(p.admin, "POST", "/api/terms", body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await app.as(p.admin, "POST", "/api/terms", { name: "first term" })).status, 409);
});
 
test("terms: making another term current switches the old one off", async () => {
  const added = await app.as(p.admin, "POST", "/api/terms", { name: "Second Term" });
  const res = await app.as(p.admin, "POST", "/api/terms/" + added.body.term.id + "/current");
  assert.equal(res.status, 200);
  const current = res.body.terms.filter((t) => t.isCurrent);
  assert.equal(current.length, 1);
  assert.equal(current[0].name, "Second Term");
 
  assert.equal((await app.as(p.admin, "GET", "/api/school")).body.school.term, "Second Term");
  assert.equal((await app.as(p.admin, "POST", "/api/terms/nope/current")).status, 404);
  // after a failed switch there is still exactly one current term
  assert.equal((await app.as(p.admin, "GET", "/api/terms")).body.terms.filter((t) => t.isCurrent).length, 1);
});
 
// ---------- classes ----------
test("classes: an administrator sees all, a teacher sees only their own", async () => {
  assert.deepEqual(names((await app.as(p.admin, "GET", "/api/classes")).body.classes), ["Grade 6A", "Grade 6B"]);
  assert.deepEqual(names((await app.as(p.ada, "GET", "/api/classes")).body.classes), ["Grade 6A"]);
  assert.deepEqual(names((await app.as(p.tom, "GET", "/api/classes")).body.classes), ["Grade 6B"]);
});
 
test("classes: create, no repeated names, delete only when empty", async () => {
  const made = await app.as(p.admin, "POST", "/api/classes", { name: "Grade 7A" });
  assert.equal(made.status, 201);
  assert.equal((await app.as(p.admin, "POST", "/api/classes", { name: "grade 7a" })).status, 409);
  assert.equal((await app.as(p.admin, "POST", "/api/classes", { name: " " })).status, 400);
 
  assert.equal((await app.as(p.admin, "DELETE", "/api/classes/" + made.body.class.id)).status, 204);
  const sixA = await app.classId(p.admin, "Grade 6A");
  assert.equal((await app.as(p.admin, "DELETE", "/api/classes/" + sixA)).status, 409); // students inside
  assert.equal((await app.as(p.admin, "DELETE", "/api/classes/nope")).status, 404);
});
 
test("classes: one class shows its members, subjects and what I may enter", async () => {
  const sixA = await app.classId(p.admin, "Grade 6A");
  const asAda = await app.as(p.ada, "GET", "/api/classes/" + sixA);
  assert.equal(asAda.status, 200);
  assert.deepEqual(names(asAda.body.students), ["Amina Khan", "Daniel Brown", "Kwame Mensah", "Sofia Rossi"]);
  assert.equal(asAda.body.enterableSubjectIds.length, 5);
 
  const sixB = await app.classId(p.admin, "Grade 6B");
  const asTom = await app.as(p.tom, "GET", "/api/classes/" + sixB);
  assert.equal(asTom.body.enterableSubjectIds.length, 2); // only Maths and English
});
 
// ---------- who is in which class ----------
test("enrolment: an administrator moves a student to another class", async () => {
  const sixA = await app.classId(p.admin, "Grade 6A");
  const sixB = await app.classId(p.admin, "Grade 6B");
 
  const moved = await app.as(p.admin, "POST", "/api/classes/" + sixB + "/students", { studentId: "s4" });
  assert.equal(moved.status, 200);
  assert.ok(names(moved.body.students).includes("Kwame Mensah"));
  const stillInA = await app.as(p.admin, "GET", "/api/classes/" + sixA);
  assert.ok(!names(stillInA.body.students).includes("Kwame Mensah")); // a student is in ONE class per term
  assert.equal((await app.as(p.admin, "GET", "/api/students/s4")).body.student.className, "Grade 6B");
 
  assert.equal((await app.as(p.admin, "POST", "/api/classes/" + sixB + "/students", { studentId: "ghost" })).status, 400);
  assert.equal((await app.as(p.admin, "POST", "/api/classes/" + sixB + "/students", {})).status, 400);
 
  assert.equal((await app.as(p.admin, "DELETE", "/api/classes/" + sixB + "/students/s4")).status, 204);
  assert.equal((await app.as(p.admin, "GET", "/api/students/s4")).body.student.classId, null);
  assert.equal((await app.as(p.admin, "DELETE", "/api/classes/" + sixB + "/students/s4")).status, 404);
});
 
test("enrolment: a student's class is remembered for each term separately", async () => {
  const sixA = await app.classId(p.admin, "Grade 6A");
  const sixB = await app.classId(p.admin, "Grade 6B");
  const t2 = await app.as(p.admin, "POST", "/api/terms", { name: "Second Term" });
 
  await app.as(p.admin, "POST", "/api/classes/" + sixB + "/students", { studentId: "s1", termId: t2.body.term.id });
  // Amina is in 6B for the second term, but still in 6A for the first
  const first = await app.as(p.admin, "GET", "/api/classes/" + sixA);
  assert.ok(names(first.body.students).includes("Amina Khan"));
  const second = await app.as(p.admin, "GET", "/api/classes/" + sixB + "?termId=" + t2.body.term.id);
  assert.deepEqual(names(second.body.students), ["Amina Khan"]);
});
 
// ---------- who teaches what ----------
test("teaching: an administrator sees, adds and removes assignments", async () => {
  const sixB = await app.classId(p.admin, "Grade 6B");
  const subjects = (await app.as(p.admin, "GET", "/api/subjects")).body.subjects;
  const users = (await app.as(p.admin, "GET", "/api/users")).body.users;
  const tom = users.find((u) => u.email === "tom@myschool.test");
 
  const before = await app.as(p.admin, "GET", "/api/classes/" + sixB + "/teachers");
  assert.equal(before.body.assignments.length, 2);
 
  const science = subjects.find((s) => s.name === "Science");
  const added = await app.as(p.admin, "POST", "/api/classes/" + sixB + "/teachers", { teacherId: tom.id, subjectId: science.id });
  assert.equal(added.status, 200);
  assert.equal(added.body.assignments.length, 3);
  // adding the same thing again changes nothing
  const again = await app.as(p.admin, "POST", "/api/classes/" + sixB + "/teachers", { teacherId: tom.id, subjectId: science.id });
  assert.equal(again.body.assignments.length, 3);
 
  const removed = await app.as(p.admin, "DELETE", "/api/classes/" + sixB + "/teachers/" + tom.id + "/" + science.id);
  assert.equal(removed.status, 204);
  assert.equal((await app.as(p.admin, "DELETE", "/api/classes/" + sixB + "/teachers/" + tom.id + "/" + science.id)).status, 404);
});
 
test("teaching: only a real teacher can be assigned, to a real class and subject", async () => {
  const sixB = await app.classId(p.admin, "Grade 6B");
  const subjects = (await app.as(p.admin, "GET", "/api/subjects")).body.subjects;
  const users = (await app.as(p.admin, "GET", "/api/users")).body.users;
  const parent = users.find((u) => u.role === "parent");
  const adminUser = users.find((u) => u.role === "admin");
 
  for (const teacherId of [parent.id, adminUser.id, "ghost"]) {
    const res = await app.as(p.admin, "POST", "/api/classes/" + sixB + "/teachers", { teacherId, subjectId: subjects[0].id });
    assert.equal(res.status, 400, teacherId);
  }
  const tom = users.find((u) => u.email === "tom@myschool.test");
  assert.equal((await app.as(p.admin, "POST", "/api/classes/" + sixB + "/teachers", { teacherId: tom.id, subjectId: "ghost" })).status, 400);
  assert.equal((await app.as(p.admin, "POST", "/api/classes/ghost/teachers", { teacherId: tom.id, subjectId: subjects[0].id })).status, 404);
});