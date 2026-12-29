// Many schools, one system: can one school EVER see or change another's data?
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { deleteSchool } from "../src/db/schools.js";
import { startTestApp } from "../support/testApp.js";
 
let app;
let a;  // school A ("my-school"): its administrator and teacher
let b;  // school B ("hilltop")
 
before(async () => {
  app = await startTestApp();
});
 
after(async () => {
  await app.stop();
});
 
beforeEach(async () => {
  await app.reset({ hilltop: true });
  a = {
    admin: await app.login("admin@myschool.test", "ChangeMe-Admin-1", "my-school"),
    teacher: await app.login("ada@myschool.test", "ChangeMe-Teacher-1", "my-school")
  };
  b = {
    admin: await app.login("admin@hilltop.test", "Hilltop-Admin-123", "hilltop"),
    teacher: await app.login("tess@hilltop.test", "Hilltop-Teacher-123", "hilltop"),
    parent: await app.login("ali@hilltop.test", "Hilltop-Parent-123", "hilltop")
  };
});
 
const as = (cookie, method, path, body) => app.call(method, path, { cookie, body });
const names = (res) => res.body.students.map((s) => s.name).sort();
 
test("each school's administrator sees only their own students", async () => {
  const listA = await as(a.admin, "GET", "/api/students");
  const listB = await as(b.admin, "GET", "/api/students");
 
  assert.equal(listA.body.students.length, 8);
  assert.equal(listB.body.students.length, 4);
  assert.deepEqual(names(listB), ["Carlos Diaz", "Noor Ali", "Priya Shah", "Tom Evans"]);
  assert.ok(!names(listA).includes("Carlos Diaz"));
  assert.ok(!names(listB).includes("Sofia Rossi"));
});
 
test("positions and class sizes are worked out inside each school", async () => {
  const listB = await as(b.admin, "GET", "/api/students");
  assert.equal(listB.body.classSize, 4);
  assert.equal(listB.body.students[0].name, "Carlos Diaz");
  assert.equal(listB.body.students[0].total, 450);
  assert.equal(listB.body.students[0].position, 1);
  assert.equal(listB.body.students[3].position, 4);
 
  // School A is unaffected: Sofia is still first there, with 439
  const listA = await as(a.admin, "GET", "/api/students");
  assert.equal(listA.body.students[0].name, "Sofia Rossi");
  assert.equal(listA.body.students[0].position, 1);
});
 
test("one school's staff cannot read another school's student, and it looks like 'not found'", async () => {
  const bReadsA = await as(b.teacher, "GET", "/api/students/s1");
  const aReadsB = await as(a.teacher, "GET", "/api/students/h1");
  const ghost = await as(a.teacher, "GET", "/api/students/no-such-id");
  assert.equal(bReadsA.status, 404);
  assert.equal(aReadsB.status, 404);
  assert.deepEqual(bReadsA.body, ghost.body);
  assert.deepEqual(aReadsB.body, ghost.body);
});
 
test("one school's administrator cannot change or delete another school's student", async () => {
  const put = await as(b.admin, "PUT", "/api/students/s1", { name: "Hacked", scores: [1, 1, 1, 1, 1] });
  const del = await as(b.admin, "DELETE", "/api/students/s1");
  assert.equal(put.status, 404);
  assert.equal(del.status, 404);
 
  const real = await as(a.admin, "GET", "/api/students/s1");
  assert.equal(real.body.student.name, "Amina Khan");
  assert.deepEqual(real.body.student.scores, [78, 65, 82, 70, 90]);
});
 
test("a new student is created in the creator's school only", async () => {
  const created = await as(b.teacher, "POST", "/api/students", { name: "Newcomer", scores: [50, 50, 50, 50, 50] });
  assert.equal(created.status, 201);
  assert.equal(created.body.student.position, 4);
 
  assert.equal((await as(b.admin, "GET", "/api/students")).body.students.length, 5);
  assert.equal((await as(a.admin, "GET", "/api/students")).body.students.length, 8);
  assert.equal((await as(a.admin, "GET", "/api/students/" + created.body.student.id)).status, 404);
});
 
test("people are separate too: each administrator sees only their own school's users", async () => {
  const listA = await as(a.admin, "GET", "/api/users");
  const listB = await as(b.admin, "GET", "/api/users");
  assert.equal(listA.body.users.length, 4);
  assert.equal(listB.body.users.length, 3);
  assert.ok(listB.body.users.every((u) => u.email.endsWith("@hilltop.test")));
  assert.ok(listA.body.users.every((u) => u.email.endsWith("@myschool.test")));
});
 
test("an administrator cannot deactivate someone in another school", async () => {
  const listA = await as(a.admin, "GET", "/api/users");
  const aTeacher = listA.body.users.find((u) => u.email === "ada@myschool.test");
 
  const res = await as(b.admin, "POST", "/api/users/" + aTeacher.id + "/active", { active: false });
  assert.equal(res.status, 404);
  assert.equal((await as(a.teacher, "GET", "/api/auth/me")).status, 200); // still signed in
});
 
test("people cannot be linked to another school's students", async () => {
  const base = { name: "Pat", email: "pat@hilltop.test", password: "Temporary-Pass-123" };
 
  const parent = await as(b.admin, "POST", "/api/users", { ...base, role: "parent", studentId: "s1" });
  assert.equal(parent.status, 400);
  assert.equal(parent.body.error, "That student does not exist");
 
  const student = await as(b.admin, "POST", "/api/users", { ...base, role: "student", studentId: "s1" });
  assert.equal(student.status, 400);
 
  // linking an existing parent to a student of another school is refused as well
  const users = await as(b.admin, "GET", "/api/users");
  const mrAli = users.body.users.find((u) => u.email === "ali@hilltop.test");
  const link = await as(b.admin, "POST", "/api/users/" + mrAli.id + "/children", { studentId: "s1" });
  assert.equal(link.status, 400);
  const me = await as(b.parent, "GET", "/api/auth/me");
  assert.deepEqual(me.body.user.childIds, ["h1"]);
});
 
test("the school code is part of signing in", async () => {
  const login = (school, email, password) =>
    app.call("POST", "/api/auth/login", { body: { school, email, password } });
 
  const wrongSchool = await login("hilltop", "admin@myschool.test", "ChangeMe-Admin-1");
  const noSchool = await login("no-such-school", "admin@hilltop.test", "Hilltop-Admin-123");
  const wrongPassword = await login("hilltop", "admin@hilltop.test", "not-the-password");
  assert.equal(wrongSchool.status, 401);
  assert.equal(noSchool.status, 401);
  assert.deepEqual(wrongSchool.body, noSchool.body);
  assert.deepEqual(wrongSchool.body, wrongPassword.body);
 
  assert.equal((await login("hilltop", "admin@hilltop.test", "Hilltop-Admin-123")).status, 200);
  // the code is not case sensitive
  assert.equal((await login("HillTop", "admin@hilltop.test", "Hilltop-Admin-123")).status, 200);
});
 
test("the same email can exist in two schools with different passwords", async () => {
  const make = (cookie, password) =>
    as(cookie, "POST", "/api/users", {
      name: "Shared Person", email: "shared@example.test", role: "teacher", password
    });
  assert.equal((await make(a.admin, "Password-for-school-A-1")).status, 201);
  assert.equal((await make(b.admin, "Password-for-school-B-1")).status, 201);
 
  const login = (school, password) =>
    app.call("POST", "/api/auth/login", { body: { school, email: "shared@example.test", password } });
  assert.equal((await login("my-school", "Password-for-school-A-1")).status, 200);
  assert.equal((await login("hilltop", "Password-for-school-B-1")).status, 200);
  assert.equal((await login("my-school", "Password-for-school-B-1")).status, 401);
  assert.equal((await login("hilltop", "Password-for-school-A-1")).status, 401);
});
 
test("failed logins in one school do not lock the same email in another", async () => {
  for (const [cookie, password] of [[a.admin, "Password-for-school-A-1"], [b.admin, "Password-for-school-B-1"]]) {
    await as(cookie, "POST", "/api/users", {
      name: "Shared Person", email: "shared@example.test", role: "teacher", password
    });
  }
  const login = (school, password) =>
    app.call("POST", "/api/auth/login", { body: { school, email: "shared@example.test", password } });
 
  for (let i = 0; i < 5; i++) {
    assert.equal((await login("my-school", "wrong-password-" + i)).status, 401);
  }
  assert.equal((await login("my-school", "Password-for-school-A-1")).status, 429); // locked in A
  assert.equal((await login("hilltop", "Password-for-school-B-1")).status, 200);   // fine in B
});
 
test("a session belongs to exactly one school", async () => {
  const schoolA = await as(a.admin, "GET", "/api/school");
  const schoolB = await as(b.admin, "GET", "/api/school");
  assert.equal(schoolA.body.school.name, "My School");
  assert.equal(schoolB.body.school.name, "Hilltop Academy");
 
  const me = await as(b.admin, "GET", "/api/auth/me");
  assert.equal(me.body.user.school.slug, "hilltop");
  assert.equal(me.body.user.school.name, "Hilltop Academy");
  assert.equal("schoolId" in me.body.user, false); // the internal id stays on the server
 
  const mine = await as(b.parent, "GET", "/api/me/students");
  assert.deepEqual(mine.body.students.map((s) => s.id), ["h1"]);
  assert.equal(mine.body.classSize, 4);
});
 
test("requests from two schools at the same moment never get mixed up", async () => {
  const requests = [];
  for (let i = 0; i < 20; i++) {
    requests.push(as(a.admin, "GET", "/api/students").then((res) => ["A", res]));
    requests.push(as(b.admin, "GET", "/api/students").then((res) => ["B", res]));
  }
  const results = await Promise.all(requests);
 
  for (const [school, res] of results) {
    assert.equal(res.status, 200);
    assert.equal(res.body.students.length, school === "A" ? 8 : 4, "school " + school);
    const ids = res.body.students.map((s) => s.id);
    assert.ok(ids.every((id) => (school === "A" ? id.startsWith("s") : id.startsWith("h"))));
  }
});
 
test("every score is stored with the school of its own student", async () => {
  await as(a.admin, "POST", "/api/students", { name: "New A", scores: [50, 50, 50, 50, 50] });
  await as(b.admin, "POST", "/api/students", { name: "New B", scores: [60, 60, 60, 60, 60] });
 
  const mismatched = await app.pool.query(
    "SELECT COUNT(*) AS n FROM scores sc JOIN students st ON st.id = sc.student_id WHERE sc.school_id <> st.school_id"
  );
  assert.equal(Number(mismatched.rows[0].n), 0);
  const total = await app.pool.query("SELECT COUNT(*) AS n FROM scores");
  assert.equal(Number(total.rows[0].n), (8 + 1) * 5 + (4 + 1) * 5);
});
 
test("the database itself refuses a score that mixes two schools", async () => {
  const schools = (await app.pool.query("SELECT id, slug FROM schools")).rows;
  const idA = schools.find((s) => s.slug === "my-school").id;
  const idB = schools.find((s) => s.slug === "hilltop").id;
  const subjectA = (await app.pool.query("SELECT id FROM subjects WHERE school_id = $1 LIMIT 1", [idA])).rows[0].id;
  const subjectB = (await app.pool.query("SELECT id FROM subjects WHERE school_id = $1 LIMIT 1", [idB])).rows[0].id;
  const termA = (await app.pool.query("SELECT id FROM terms WHERE school_id = $1", [idA])).rows[0].id;
  const insert = (schoolId, studentId, subjectId, termId) =>
    app.pool.query(
      "INSERT INTO scores (school_id, student_id, subject_id, term_id, value) VALUES ($1, $2, $3, $4, 50)",
      [schoolId, studentId, subjectId, termId]
    );
 
  // school A's score, but pointing at school B's STUDENT
  await assert.rejects(() => insert(idA, "h1", subjectA, termA));
  // school A's student, but pointing at school B's SUBJECT
  await assert.rejects(() => insert(idA, "s1", subjectB, termA));
  // school B writing about school A's student
  await assert.rejects(() => insert(idB, "s1", subjectB, termA));
});
 
test("the database itself refuses a parent link that mixes two schools", async () => {
  const schools = (await app.pool.query("SELECT id, slug FROM schools")).rows;
  const idA = schools.find((s) => s.slug === "my-school").id;
  const idB = schools.find((s) => s.slug === "hilltop").id;
  const parentA = (await app.pool.query("SELECT id FROM users WHERE email = 'khan@myschool.test'")).rows[0].id;
  const parentB = (await app.pool.query("SELECT id FROM users WHERE email = 'ali@hilltop.test'")).rows[0].id;
  const link = (schoolId, parentId, studentId) =>
    app.pool.query(
      "INSERT INTO parent_students (school_id, parent_id, student_id) VALUES ($1, $2, $3)",
      [schoolId, parentId, studentId]
    );
 
  await assert.rejects(() => link(idA, parentA, "h1")); // a school-A parent and a school-B child
  await assert.rejects(() => link(idB, parentB, "s1")); // a school-B parent and a school-A child
  await link(idB, parentB, "h2");                       // a proper link is fine
});
 
test("a school id sent in the body, the address or a header is ignored", async () => {
  const schoolB = (await app.pool.query("SELECT id FROM schools WHERE slug = 'hilltop'")).rows[0].id;
 
  const created = await app.call("POST", "/api/students?schoolId=" + schoolB, {
    cookie: a.admin,
    body: { name: "Sneaky", scores: [50, 50, 50, 50, 50], schoolId: schoolB, school_id: schoolB, school: "hilltop" },
    headers: { "X-School-Id": schoolB, "X-School": "hilltop" }
  });
  assert.equal(created.status, 201);
 
  const owner = await app.pool.query("SELECT school_id FROM students WHERE id = $1", [created.body.student.id]);
  assert.notEqual(owner.rows[0].school_id, schoolB); // it landed in the school of the person who sent it
  assert.equal((await as(b.admin, "GET", "/api/students")).body.students.length, 4);
});
 
test("route files never touch the database or a school id directly", async () => {
  const folder = new URL("../src/routes/", import.meta.url);
  const files = (await readdir(folder)).filter((name) => name.endsWith(".js"));
  assert.ok(files.length >= 4);
 
  for (const file of files) {
    const text = await readFile(new URL(file, folder), "utf-8");
    assert.doesNotMatch(text, /\bpool\b/, file + " must not use the database pool");
    assert.doesNotMatch(text, /school_id|schoolId/, file + " must not handle a school id");
    assert.doesNotMatch(text, /\b(SELECT|INSERT INTO|DELETE FROM)\b/, file + " must not contain SQL");
  }
});
 
test("deleting a school removes everything it owns and leaves other schools untouched", async () => {
  const schoolB = (await app.pool.query("SELECT id FROM schools WHERE slug = 'hilltop'")).rows[0].id;
  const count = async (table, schoolId) =>
    Number((await app.pool.query("SELECT COUNT(*) AS n FROM " + table + " WHERE school_id = $1", [schoolId])).rows[0].n);
  const schoolA = (await app.pool.query("SELECT id FROM schools WHERE slug = 'my-school'")).rows[0].id;
 
  for (const table of ["students", "scores", "users", "subjects", "terms", "parent_students"]) {
    assert.ok((await count(table, schoolB)) > 0, table + " should have data before");
  }
 
  assert.equal(await deleteSchool(app.pool, "hilltop"), true);
 
  for (const table of ["students", "scores", "users", "subjects", "terms", "parent_students"]) {
    assert.equal(await count(table, schoolB), 0, table + " should be empty after");
  }
  const sessions = await app.pool.query("SELECT COUNT(*) AS n FROM sessions");
  assert.equal(Number(sessions.rows[0].n), 2); // only school A's two signed-in people remain
 
  // school A is exactly as it was
  assert.equal(await count("students", schoolA), 8);
  assert.equal(await count("scores", schoolA), 40);
  assert.equal(await count("users", schoolA), 4);
 
  // school B's old cookies are worthless, and the school code no longer exists
  assert.equal((await as(b.admin, "GET", "/api/auth/me")).status, 401);
  const again = await app.call("POST", "/api/auth/login", {
    body: { school: "hilltop", email: "admin@hilltop.test", password: "Hilltop-Admin-123" }
  });
  assert.equal(again.status, 401);
  assert.equal(await deleteSchool(app.pool, "hilltop"), false);
});