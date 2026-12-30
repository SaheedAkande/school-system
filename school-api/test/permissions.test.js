// WHO may do WHAT. The permissions table of the handout, as code.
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
 
const as = (...args) => app.as(...args);
 
test("nobody signed in: every protected route says 401", async () => {
  const routes = [
    ["GET", "/api/school"], ["GET", "/api/me/students"],
    ["GET", "/api/students"], ["POST", "/api/students"], ["GET", "/api/students/s1"], ["GET", "/api/students/s1/report"],
    ["GET", "/api/subjects"], ["POST", "/api/subjects"], ["GET", "/api/terms"], ["POST", "/api/terms"],
    ["GET", "/api/classes"], ["POST", "/api/classes"], ["GET", "/api/classes/x/broadsheet"],
    ["GET", "/api/classes/x/sheet"], ["PUT", "/api/classes/x/sheet"], ["GET", "/api/classes/x/attendance"],
    ["PUT", "/api/classes/x/attendance"], ["GET", "/api/announcements"], ["POST", "/api/announcements"],
    ["GET", "/api/users"], ["POST", "/api/users"]
  ];
  for (const [method, path] of routes) {
    const res = await app.call(method, path, { body: method === "GET" ? undefined : {} });
    assert.equal(res.status, 401, method + " " + path);
  }
});
 
test("a teacher cannot do the administrator's work", async () => {
  const attempts = [
    ["POST", "/api/subjects", { name: "Art" }],
    ["PUT", "/api/subjects/x", { name: "Art" }],
    ["DELETE", "/api/subjects/x"],
    ["POST", "/api/terms", { name: "Second Term" }],
    ["POST", "/api/terms/x/current"],
    ["POST", "/api/classes", { name: "Grade 9" }],
    ["DELETE", "/api/classes/" + sixA],
    ["POST", "/api/classes/" + sixA + "/students", { studentId: "s5" }],
    ["DELETE", "/api/classes/" + sixA + "/students/s1"],
    ["GET", "/api/classes/" + sixA + "/teachers"],
    ["POST", "/api/classes/" + sixA + "/teachers", { teacherId: "x", subjectId: "y" }],
    ["POST", "/api/students", { name: "New Pupil" }],
    ["PUT", "/api/students/s1", { name: "Renamed" }],
    ["DELETE", "/api/students/s1"],
    ["GET", "/api/users"],
    ["POST", "/api/users", { name: "Sneaky", email: "s@myschool.test", role: "admin", password: "Sneaky-Password-1" }]
  ];
  for (const [method, path, body] of attempts) {
    const res = await as(p.ada, method, path, body);
    assert.equal(res.status, 403, method + " " + path);
  }
  const users = await as(p.admin, "GET", "/api/users");
  assert.ok(!users.body.users.some((u) => u.email === "s@myschool.test"));
  assert.equal((await as(p.admin, "GET", "/api/students/s1")).status, 200); // nothing was deleted
});
 
test("parents and students cannot use any staff tool", async () => {
  const attempts = [
    ["GET", "/api/students"], ["POST", "/api/students", { name: "X" }], ["DELETE", "/api/students/s1"],
    ["GET", "/api/classes"], ["GET", "/api/classes/" + sixA], ["GET", "/api/classes/" + sixA + "/broadsheet"],
    ["GET", "/api/classes/" + sixA + "/sheet"], ["PUT", "/api/classes/" + sixA + "/sheet", {}],
    ["GET", "/api/classes/" + sixA + "/attendance"], ["PUT", "/api/classes/" + sixA + "/attendance", {}],
    ["POST", "/api/announcements", { title: "t", body: "b", audience: "everyone" }],
    ["POST", "/api/subjects", { name: "Art" }], ["GET", "/api/users"]
  ];
  for (const cookie of [p.parent, p.student]) {
    for (const [method, path, body] of attempts) {
      assert.equal((await as(cookie, method, path, body)).status, 403, method + " " + path);
    }
  }
});
 
test("parents and students can read the shared school information", async () => {
  for (const cookie of [p.parent, p.student]) {
    assert.equal((await as(cookie, "GET", "/api/school")).status, 200);
    assert.equal((await as(cookie, "GET", "/api/subjects")).status, 200);
    assert.equal((await as(cookie, "GET", "/api/terms")).status, 200);
    assert.equal((await as(cookie, "GET", "/api/announcements")).status, 200);
  }
});
 
test("a teacher sees only the students of their own classes", async () => {
  const ada = await as(p.ada, "GET", "/api/students");
  const tom = await as(p.tom, "GET", "/api/students");
  assert.deepEqual(ada.body.students.map((s) => s.id).sort(), ["s1", "s2", "s3", "s4"]);
  assert.deepEqual(tom.body.students.map((s) => s.id).sort(), ["s5", "s6", "s7", "s8"]);
  assert.equal((await as(p.admin, "GET", "/api/students")).body.students.length, 8);
 
  // the same rule through "my view"
  assert.deepEqual((await as(p.tom, "GET", "/api/me/students")).body.students.map((s) => s.id).sort(), ["s5", "s6", "s7", "s8"]);
});
 
test("a teacher cannot open another class's student, and it looks like 'not found'", async () => {
  assert.equal((await as(p.ada, "GET", "/api/students/s2")).status, 200);
  const other = await as(p.ada, "GET", "/api/students/s6");  // Grade 6B
  const ghost = await as(p.ada, "GET", "/api/students/no-such-student");
  assert.equal(other.status, 404);
  assert.deepEqual(other.body, ghost.body);
  assert.equal((await as(p.ada, "GET", "/api/students/s6/report")).status, 404);
});
 
test("a teacher whose class assignment is removed loses access immediately", async () => {
  const users = (await as(p.admin, "GET", "/api/users")).body.users;
  const tom = users.find((u) => u.email === "tom@myschool.test");
  const subjects = (await as(p.admin, "GET", "/api/subjects")).body.subjects;
  for (const subject of subjects.slice(0, 2)) {
    await as(p.admin, "DELETE", "/api/classes/" + sixB + "/teachers/" + tom.id + "/" + subject.id);
  }
  assert.equal((await as(p.tom, "GET", "/api/classes")).body.classes.length, 0);
  assert.equal((await as(p.tom, "GET", "/api/classes/" + sixB + "/broadsheet")).status, 404);
  assert.equal((await as(p.tom, "GET", "/api/students")).body.students.length, 0);
});
 
test("parent: can open their own child's record and report, nobody else's", async () => {
  assert.equal((await as(p.parent, "GET", "/api/students/s1")).status, 200);
  assert.equal((await as(p.parent, "GET", "/api/students/s1/report")).body.report.position, 2);
  assert.equal((await as(p.parent, "GET", "/api/students/s2")).status, 404);
  assert.equal((await as(p.parent, "GET", "/api/students/s2/report")).status, 404);
});
 
test("parent and student: /api/me/students shows only their own record", async () => {
  for (const cookie of [p.parent, p.student]) {
    const res = await as(cookie, "GET", "/api/me/students");
    assert.deepEqual(res.body.students.map((s) => [s.id, s.className]), [["s1", "Grade 6A"]]);
  }
  assert.equal((await as(p.admin, "GET", "/api/me/students")).body.students.length, 8);
});
 
test("student: reads only their own record, and cannot change anything", async () => {
  assert.equal((await as(p.student, "GET", "/api/students/s1/report")).status, 200);
  assert.equal((await as(p.student, "GET", "/api/students/s3/report")).status, 404);
  assert.equal((await as(p.student, "PUT", "/api/students/s1", { name: "Hacked" })).status, 403);
  const sheet = await as(p.student, "PUT", "/api/classes/" + sixA + "/sheet", {
    subjectId: "x", scores: [{ studentId: "s1", value: 100 }]
  });
  assert.equal(sheet.status, 403);
  const real = await as(p.admin, "GET", "/api/students/s1/report");
  assert.deepEqual(real.body.report.scores, [78, 65, 82, 70, 90]);
});
 
test("admin: can create a parent linked to a child, who then sees only that child", async () => {
  const made = await as(p.admin, "POST", "/api/users", {
    name: "Mr Brown", email: "brown@myschool.test", role: "parent",
    password: "Temporary-Pass-123", studentId: "s2"
  });
  assert.equal(made.status, 201);
  assert.deepEqual(made.body.user.childIds, ["s2"]);
 
  const cookie = await app.login("brown@myschool.test", "Temporary-Pass-123");
  await app.call("POST", "/api/auth/change-password", {
    cookie, body: { currentPassword: "Temporary-Pass-123", newPassword: "Another-long-secret-1" }
  });
  const mine = await as(cookie, "GET", "/api/me/students");
  assert.deepEqual(mine.body.students.map((s) => s.id), ["s2"]);
  assert.equal((await as(cookie, "GET", "/api/students/s1/report")).status, 404);
});
 
test("admin: a parent can be linked to a second child", async () => {
  const users = await as(p.admin, "GET", "/api/users");
  const khan = users.body.users.find((u) => u.email === "khan@myschool.test");
  const res = await as(p.admin, "POST", "/api/users/" + khan.id + "/children", { studentId: "s4" });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.user.childIds, ["s1", "s4"]);
  const mine = await as(p.parent, "GET", "/api/me/students");
  assert.deepEqual(mine.body.students.map((s) => s.id).sort(), ["s1", "s4"]);
});
 
test("creating users: validation and duplicates", async () => {
  const base = { name: "Pat", email: "pat@myschool.test", role: "teacher", password: "Temporary-Pass-123" };
  const bad = [
    { ...base, email: "not-an-email" }, { ...base, role: "wizard" }, { ...base, password: "short" },
    { ...base, password: "password1" }, { ...base, name: "   " }, { ...base, role: "student" },
    { ...base, role: "parent", studentId: "" }, { ...base, role: "parent", studentId: "ghost" }, { name: "Pat" }
  ];
  for (const body of bad) {
    assert.equal((await as(p.admin, "POST", "/api/users", body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await as(p.admin, "POST", "/api/users", base)).status, 201);
  assert.equal((await as(p.admin, "POST", "/api/users", { ...base, email: "PAT@myschool.test" })).status, 409);
});
 
test("extra fields sent by the client are ignored (no mass assignment)", async () => {
  const res = await as(p.admin, "POST", "/api/users", {
    name: "Pat", email: "pat@myschool.test", role: "teacher", password: "Temporary-Pass-123",
    mustChangePassword: false, isActive: false, id: "hacked-id"
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.user.mustChangePassword, true);
  assert.equal(res.body.user.isActive, true);
  assert.notEqual(res.body.user.id, "hacked-id");
});
 
test("the users list never contains password hashes, and lists all five people", async () => {
  const res = await as(p.admin, "GET", "/api/users");
  assert.equal(res.body.users.length, 5);
  const text = JSON.stringify(res.body);
  assert.equal(text.includes("scrypt"), false);
  assert.equal(text.includes("hash"), false);
});
 
test("an admin cannot deactivate their own account", async () => {
  const users = await as(p.admin, "GET", "/api/users");
  const me = users.body.users.find((u) => u.role === "admin");
  assert.equal((await as(p.admin, "POST", "/api/users/" + me.id + "/active", { active: false })).status, 400);
});