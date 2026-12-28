// WHO may do WHAT. Every row of the permissions table in the handout is tested here.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startTestApp } from "../support/testApp.js";
 
let app;
let admin;
let teacher;
let parent;   // Mrs Khan: parent of s1 (Amina)
let student;  // Amina Khan: the student s1
 
before(async () => {
  app = await startTestApp();
});
 
after(async () => {
  await app.stop();
});
 
beforeEach(async () => {
  await app.reset();
  admin = await app.login("admin@myschool.test", "ChangeMe-Admin-1");
  teacher = await app.login("ada@myschool.test", "ChangeMe-Teacher-1");
  parent = await app.login("khan@myschool.test", "ChangeMe-Parent-1");
  student = await app.login("amina@myschool.test", "ChangeMe-Student-1");
});
 
const as = (cookie, method, path, body) => app.call(method, path, { cookie, body });
const GOOD = { name: "Test Student", scores: [60, 60, 60, 60, 60] };
 
test("nobody signed in: every protected route says 401", async () => {
  const routes = [
    ["GET", "/api/school"],
    ["GET", "/api/students"],
    ["GET", "/api/students/s1"],
    ["POST", "/api/students"],
    ["PUT", "/api/students/s1"],
    ["DELETE", "/api/students/s1"],
    ["GET", "/api/me/students"],
    ["GET", "/api/users"],
    ["POST", "/api/users"]
  ];
  for (const [method, path] of routes) {
    const res = await app.call(method, path, { body: method === "GET" ? undefined : {} });
    assert.equal(res.status, 401, method + " " + path);
  }
});
 
test("admin: may do everything with students", async () => {
  assert.equal((await as(admin, "GET", "/api/students")).status, 200);
  const created = await as(admin, "POST", "/api/students", GOOD);
  assert.equal(created.status, 201);
  const id = created.body.student.id;
  assert.equal((await as(admin, "PUT", "/api/students/" + id, GOOD)).status, 200);
  assert.equal((await as(admin, "DELETE", "/api/students/" + id)).status, 204);
});
 
test("teacher: may list, read, create and update students, but NOT delete", async () => {
  assert.equal((await as(teacher, "GET", "/api/students")).status, 200);
  assert.equal((await as(teacher, "GET", "/api/students/s2")).status, 200);
  const created = await as(teacher, "POST", "/api/students", GOOD);
  assert.equal(created.status, 201);
  const id = created.body.student.id;
  assert.equal((await as(teacher, "PUT", "/api/students/" + id, GOOD)).status, 200);
 
  const del = await as(teacher, "DELETE", "/api/students/" + id);
  assert.equal(del.status, 403);
  assert.equal((await as(admin, "GET", "/api/students/" + id)).status, 200); // still there
});
 
test("teacher: may NOT manage users", async () => {
  assert.equal((await as(teacher, "GET", "/api/users")).status, 403);
  const make = await as(teacher, "POST", "/api/users", {
    name: "Sneaky", email: "sneaky@myschool.test", role: "admin", password: "Sneaky-Password-1"
  });
  assert.equal(make.status, 403);
  const users = await as(admin, "GET", "/api/users");
  assert.ok(!users.body.users.some((u) => u.email === "sneaky@myschool.test"));
});
 
test("parent: cannot list the whole class, cannot change or delete anything", async () => {
  assert.equal((await as(parent, "GET", "/api/students")).status, 403);
  assert.equal((await as(parent, "POST", "/api/students", GOOD)).status, 403);
  assert.equal((await as(parent, "PUT", "/api/students/s1", GOOD)).status, 403);
  assert.equal((await as(parent, "DELETE", "/api/students/s1")).status, 403);
  assert.equal((await as(parent, "GET", "/api/users")).status, 403);
});
 
test("parent: can open their OWN child's record, with the true class position", async () => {
  const res = await as(parent, "GET", "/api/students/s1");
  assert.equal(res.status, 200);
  assert.equal(res.body.student.name, "Amina Khan");
  assert.equal(res.body.student.position, 3);
});
 
test("parent: someone else's child looks exactly like a student who does not exist", async () => {
  const other = await as(parent, "GET", "/api/students/s2");        // real student, not theirs
  const ghost = await as(parent, "GET", "/api/students/does-not-exist");
  assert.equal(other.status, 404);
  assert.equal(ghost.status, 404);
  assert.deepEqual(other.body, ghost.body); // nothing leaks about which ids exist
});
 
test("parent and student: /api/me/students shows only their own record, ranked in the whole class", async () => {
  for (const cookie of [parent, student]) {
    const res = await as(cookie, "GET", "/api/me/students");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.students.map((s) => s.id), ["s1"]);
    assert.equal(res.body.students[0].position, 3);
    assert.equal(res.body.classSize, 8);
  }
});
 
test("staff: /api/me/students shows everyone", async () => {
  const res = await as(teacher, "GET", "/api/me/students");
  assert.equal(res.body.students.length, 8);
});
 
test("student: can read only their own record, nothing else", async () => {
  assert.equal((await as(student, "GET", "/api/students/s1")).status, 200);
  assert.equal((await as(student, "GET", "/api/students/s3")).status, 404);
  assert.equal((await as(student, "GET", "/api/students")).status, 403);
  assert.equal((await as(student, "PUT", "/api/students/s1", GOOD)).status, 403);
  assert.equal((await as(student, "DELETE", "/api/students/s1")).status, 403);
});
 
test("a student cannot change their own scores, even through the API directly", async () => {
  await as(student, "PUT", "/api/students/s1", { name: "Amina Khan", scores: [100, 100, 100, 100, 100] });
  const real = await as(admin, "GET", "/api/students/s1");
  assert.deepEqual(real.body.student.scores, [78, 65, 82, 70, 90]);
});
 
test("admin: can create a parent linked to a child, who then sees only that child", async () => {
  const made = await as(admin, "POST", "/api/users", {
    name: "Mr Brown", email: "brown@myschool.test", role: "parent",
    password: "Temporary-Pass-123", studentId: "s2"
  });
  assert.equal(made.status, 201);
  assert.deepEqual(made.body.user.childIds, ["s2"]);
 
  // first sign-in: must change the password
  const cookie = await app.login("brown@myschool.test", "Temporary-Pass-123");
  await app.call("POST", "/api/auth/change-password", {
    cookie, body: { currentPassword: "Temporary-Pass-123", newPassword: "Another-long-secret-1" }
  });
  const mine = await as(cookie, "GET", "/api/me/students");
  assert.deepEqual(mine.body.students.map((s) => s.id), ["s2"]);
  assert.equal((await as(cookie, "GET", "/api/students/s1")).status, 404);
});
 
test("admin: a parent can be linked to a second child", async () => {
  const users = await as(admin, "GET", "/api/users");
  const khan = users.body.users.find((u) => u.email === "khan@myschool.test");
  const res = await as(admin, "POST", "/api/users/" + khan.id + "/children", { studentId: "s4" });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.user.childIds, ["s1", "s4"]);
 
  const mine = await as(parent, "GET", "/api/me/students");
  assert.deepEqual(mine.body.students.map((s) => s.id).sort(), ["s1", "s4"]);
});
 
test("creating users: validation and duplicates", async () => {
  const base = { name: "Pat", email: "pat@myschool.test", role: "teacher", password: "Temporary-Pass-123" };
  const bad = [
    { ...base, email: "not-an-email" },
    { ...base, role: "wizard" },
    { ...base, password: "short" },
    { ...base, password: "password1" },
    { ...base, name: "   " },
    { ...base, role: "student" },                      // a student needs a student record
    { ...base, role: "parent", studentId: "" },        // an empty link is not a link
    { ...base, role: "parent", studentId: "ghost" },   // that student does not exist
    { name: "Pat" }
  ];
  for (const body of bad) {
    const res = await as(admin, "POST", "/api/users", body);
    assert.equal(res.status, 400, JSON.stringify(body));
  }
  assert.equal((await as(admin, "POST", "/api/users", base)).status, 201);
  // the same email again, in a different letter case
  const dup = await as(admin, "POST", "/api/users", { ...base, email: "PAT@myschool.test" });
  assert.equal(dup.status, 409);
});
 
test("extra fields sent by the client are ignored (no mass assignment)", async () => {
  const res = await as(admin, "POST", "/api/users", {
    name: "Pat", email: "pat@myschool.test", role: "teacher", password: "Temporary-Pass-123",
    mustChangePassword: false, isActive: false, id: "hacked-id"
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.user.mustChangePassword, true);
  assert.equal(res.body.user.isActive, true);
  assert.notEqual(res.body.user.id, "hacked-id");
});
 
test("the users list never contains password hashes", async () => {
  const res = await as(admin, "GET", "/api/users");
  assert.equal(res.body.users.length, 4);
  const text = JSON.stringify(res.body);
  assert.equal(text.includes("scrypt"), false);
  assert.equal(text.includes("hash"), false);
});
 
test("an admin cannot deactivate their own account", async () => {
  const users = await as(admin, "GET", "/api/users");
  const me = users.body.users.find((u) => u.role === "admin");
  const res = await as(admin, "POST", "/api/users/" + me.id + "/active", { active: false });
  assert.equal(res.status, 400);
});