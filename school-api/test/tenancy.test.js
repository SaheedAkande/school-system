// Many schools, one system: can one school EVER see or change another's data?
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { deleteSchool } from "../src/db/schools.js";
import { startTestApp } from "../support/testApp.js";
 
let app;
let p;       // school A: admin, ada, tom, parent, student  | school B: bAdmin, bTeacher, bParent
let sixA;    // school A's "Grade 6A"
let grade5;  // school B's "Grade 5"
 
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
  grade5 = await app.classId(p.bAdmin, "Grade 5");
});
 
const as = (...args) => app.as(...args);
const ids = (res, key = "students") => res.body[key].map((x) => x.id).sort();
 
test("each school's administrator sees only their own students, classes and subjects", async () => {
  assert.equal((await as(p.admin, "GET", "/api/students")).body.students.length, 8);
  assert.deepEqual(ids(await as(p.bAdmin, "GET", "/api/students")), ["h1", "h2", "h3", "h4"]);
  assert.deepEqual((await as(p.bAdmin, "GET", "/api/classes")).body.classes.map((c) => c.name), ["Grade 5"]);
  assert.deepEqual((await as(p.admin, "GET", "/api/classes")).body.classes.map((c) => c.name), ["Grade 6A", "Grade 6B"]);
 
  // subjects are each school's own: Hilltop adds one, My School does not get it
  await as(p.bAdmin, "POST", "/api/subjects", { name: "Art" });
  assert.equal((await as(p.bAdmin, "GET", "/api/subjects")).body.subjects.length, 6);
  assert.equal((await as(p.admin, "GET", "/api/subjects")).body.subjects.length, 5);
  // and the same name is allowed in the other school
  assert.equal((await as(p.admin, "POST", "/api/subjects", { name: "Art" })).status, 201);
});
 
test("terms are separate: each school has its own current term", async () => {
  const t = await as(p.bAdmin, "POST", "/api/terms", { name: "Second Term" });
  await as(p.bAdmin, "POST", "/api/terms/" + t.body.term.id + "/current");
  assert.equal((await as(p.bAdmin, "GET", "/api/school")).body.school.term, "Second Term");
  assert.equal((await as(p.admin, "GET", "/api/school")).body.school.term, "First Term");
});
 
test("positions and class sizes are worked out inside each school", async () => {
  const b = await as(p.bAdmin, "GET", "/api/classes/" + grade5 + "/broadsheet");
  assert.equal(b.body.classSize, 4);
  assert.deepEqual(b.body.students.map((s) => [s.name, s.position]), [
    ["Carlos Diaz", 1], ["Noor Ali", 2], ["Priya Shah", 3], ["Tom Evans", 4]
  ]);
  const a = await as(p.admin, "GET", "/api/classes/" + sixA + "/broadsheet");
  assert.equal(a.body.students[0].name, "Sofia Rossi");
});
 
test("another school's records look like 'not found': students, reports and classes", async () => {
  const ghost = await as(p.ada, "GET", "/api/students/no-such-id");
  const attempts = [
    [p.bAdmin, "GET", "/api/students/s1"],
    [p.bAdmin, "GET", "/api/students/s1/report"],
    [p.admin, "GET", "/api/students/h1"],
    [p.admin, "GET", "/api/students/h1/report"]
  ];
  for (const [cookie, method, path] of attempts) {
    const res = await as(cookie, method, path);
    assert.equal(res.status, 404, path);
    assert.deepEqual(res.body, ghost.body, path);
  }
  const classAttempts = [
    ["GET", "/api/classes/" + sixA],
    ["GET", "/api/classes/" + sixA + "/broadsheet"],
    ["GET", "/api/classes/" + sixA + "/attendance"],
    ["GET", "/api/classes/" + sixA + "/teachers"]
  ];
  for (const [method, path] of classAttempts) {
    assert.equal((await as(p.bAdmin, method, path)).status, 404, path);
  }
});
 
test("one school's administrator cannot change or delete another school's data", async () => {
  const subjects = (await as(p.admin, "GET", "/api/subjects")).body.subjects;
  const attempts = [
    ["PUT", "/api/students/s1", { name: "Hacked" }],
    ["DELETE", "/api/students/s1"],
    ["PUT", "/api/subjects/" + subjects[0].id, { name: "Hacked" }],
    ["DELETE", "/api/subjects/" + subjects[0].id],
    ["DELETE", "/api/classes/" + sixA],
    ["PUT", "/api/classes/" + sixA + "/sheet", { subjectId: subjects[0].id, scores: [{ studentId: "s1", value: 1 }] }],
    ["PUT", "/api/classes/" + sixA + "/attendance", { date: "2026-02-10", marks: [{ studentId: "s1", status: "absent" }] }]
  ];
  for (const [method, path, body] of attempts) {
    const res = await as(p.bAdmin, method, path, body);
    assert.equal(res.status, 404, method + " " + path);
  }
  const real = await as(p.admin, "GET", "/api/students/s1/report");
  assert.equal(real.body.report.student.name, "Amina Khan");
  assert.deepEqual(real.body.report.scores, [78, 65, 82, 70, 90]);
  assert.equal(Number((await app.pool.query("SELECT COUNT(*) AS n FROM attendance")).rows[0].n), 0);
});
 
test("classes, students and teachers cannot be mixed across schools", async () => {
  const subjectB = (await as(p.bAdmin, "GET", "/api/subjects")).body.subjects[0].id;
  const usersA = (await as(p.admin, "GET", "/api/users")).body.users;
  const adaA = usersA.find((u) => u.email === "ada@myschool.test");
  const tess = (await as(p.bAdmin, "GET", "/api/users")).body.users.find((u) => u.email === "tess@hilltop.test");
 
  // school B's administrator cannot put A's student into B's class
  assert.equal((await as(p.bAdmin, "POST", "/api/classes/" + grade5 + "/students", { studentId: "s1" })).status, 400);
  // ...nor assign A's teacher to B's class
  assert.equal((await as(p.bAdmin, "POST", "/api/classes/" + grade5 + "/teachers", { teacherId: adaA.id, subjectId: subjectB })).status, 400);
  // ...nor give A's teacher a B subject through A's class (A's admin trying B's subject id)
  assert.equal((await as(p.admin, "POST", "/api/classes/" + sixA + "/teachers", { teacherId: adaA.id, subjectId: subjectB })).status, 400);
  assert.equal((await as(p.admin, "POST", "/api/classes/" + sixA + "/teachers", { teacherId: tess.id, subjectId: subjectB })).status, 400);
  // a student cannot be created into another school's class
  assert.equal((await as(p.bAdmin, "POST", "/api/students", { name: "X", classId: sixA })).status, 400);
  // nothing leaked in
  assert.deepEqual(ids(await as(p.bAdmin, "GET", "/api/students")), ["h1", "h2", "h3", "h4"]);
});
 
test("people are separate: each administrator sees only their own school's users", async () => {
  const a = await as(p.admin, "GET", "/api/users");
  const b = await as(p.bAdmin, "GET", "/api/users");
  assert.equal(a.body.users.length, 5);
  assert.equal(b.body.users.length, 3);
  assert.ok(b.body.users.every((u) => u.email.endsWith("@hilltop.test")));
 
  const ada = a.body.users.find((u) => u.email === "ada@myschool.test");
  assert.equal((await as(p.bAdmin, "POST", "/api/users/" + ada.id + "/active", { active: false })).status, 404);
  assert.equal((await as(p.ada, "GET", "/api/auth/me")).status, 200); // still signed in
});
 
test("people cannot be linked to another school's students", async () => {
  const base = { name: "Pat", email: "pat@hilltop.test", password: "Temporary-Pass-123" };
  assert.equal((await as(p.bAdmin, "POST", "/api/users", { ...base, role: "parent", studentId: "s1" })).status, 400);
  assert.equal((await as(p.bAdmin, "POST", "/api/users", { ...base, role: "student", studentId: "s1" })).status, 400);
 
  const mrAli = (await as(p.bAdmin, "GET", "/api/users")).body.users.find((u) => u.email === "ali@hilltop.test");
  assert.equal((await as(p.bAdmin, "POST", "/api/users/" + mrAli.id + "/children", { studentId: "s1" })).status, 400);
  assert.deepEqual((await as(p.bParent, "GET", "/api/auth/me")).body.user.childIds, ["h1"]);
});
 
test("announcements and attendance never cross schools", async () => {
  await as(p.bAdmin, "POST", "/api/announcements", { title: "Hilltop only", body: "Hello", audience: "everyone" });
  assert.ok(!(await as(p.parent, "GET", "/api/announcements")).body.announcements.some((a) => a.title === "Hilltop only"));
  assert.deepEqual((await as(p.bParent, "GET", "/api/announcements")).body.announcements.map((a) => a.title), ["Hilltop only"]);
 
  const notice = (await as(p.admin, "GET", "/api/announcements")).body.announcements[0];
  assert.equal((await as(p.bAdmin, "DELETE", "/api/announcements/" + notice.id)).status, 404);
 
  await as(p.bTeacher, "PUT", "/api/classes/" + grade5 + "/attendance", {
    date: "2026-02-10", marks: [{ studentId: "h1", status: "absent" }]
  });
  const ada = await as(p.ada, "GET", "/api/classes/" + sixA + "/attendance?date=2026-02-10");
  assert.ok(ada.body.students.every((s) => s.status === null));
});
 
test("the school code is part of signing in", async () => {
  const login = (school, email, password) =>
    app.call("POST", "/api/auth/login", { body: { school, email, password } });
 
  const wrongSchool = await login("hilltop", "admin@myschool.test", "ChangeMe-Admin-1");
  const noSchool = await login("no-such-school", "admin@hilltop.test", "Hilltop-Admin-123");
  const wrongPassword = await login("hilltop", "admin@hilltop.test", "not-the-password");
  assert.equal(wrongSchool.status, 401);
  assert.deepEqual(wrongSchool.body, noSchool.body);
  assert.deepEqual(wrongSchool.body, wrongPassword.body);
 
  assert.equal((await login("hilltop", "admin@hilltop.test", "Hilltop-Admin-123")).status, 200);
  assert.equal((await login("HillTop", "admin@hilltop.test", "Hilltop-Admin-123")).status, 200);
});
 
test("the same email can exist in two schools with different passwords", async () => {
  const make = (cookie, password) =>
    as(cookie, "POST", "/api/users", { name: "Shared", email: "shared@example.test", role: "teacher", password });
  assert.equal((await make(p.admin, "Password-for-school-A-1")).status, 201);
  assert.equal((await make(p.bAdmin, "Password-for-school-B-1")).status, 201);
 
  const login = (school, password) =>
    app.call("POST", "/api/auth/login", { body: { school, email: "shared@example.test", password } });
  assert.equal((await login("my-school", "Password-for-school-A-1")).status, 200);
  assert.equal((await login("hilltop", "Password-for-school-B-1")).status, 200);
  assert.equal((await login("my-school", "Password-for-school-B-1")).status, 401);
});
 
test("a session belongs to exactly one school", async () => {
  assert.equal((await as(p.admin, "GET", "/api/school")).body.school.name, "My School");
  assert.equal((await as(p.bAdmin, "GET", "/api/school")).body.school.name, "Hilltop Academy");
  const me = await as(p.bAdmin, "GET", "/api/auth/me");
  assert.equal(me.body.user.school.slug, "hilltop");
  assert.equal("schoolId" in me.body.user, false); // the internal id stays on the server
});
 
test("requests from two schools at the same moment never get mixed up", async () => {
  const requests = [];
  for (let i = 0; i < 15; i++) {
    requests.push(as(p.admin, "GET", "/api/students").then((res) => ["A", res]));
    requests.push(as(p.bAdmin, "GET", "/api/students").then((res) => ["B", res]));
    requests.push(as(p.bAdmin, "GET", "/api/classes/" + grade5 + "/broadsheet").then((res) => ["B2", res]));
  }
  for (const [school, res] of await Promise.all(requests)) {
    assert.equal(res.status, 200);
    const found = res.body.students.map((s) => s.id);
    assert.equal(found.length, school === "A" ? 8 : 4, school);
    assert.ok(found.every((id) => (school === "A" ? id.startsWith("s") : id.startsWith("h"))));
  }
});
 
test("a school id sent in the body, the address or a header is ignored", async () => {
  const schoolB = (await app.pool.query("SELECT id FROM schools WHERE slug = 'hilltop'")).rows[0].id;
  const created = await app.call("POST", "/api/students?schoolId=" + schoolB, {
    cookie: p.admin,
    body: { name: "Sneaky", schoolId: schoolB, school_id: schoolB, school: "hilltop" },
    headers: { "X-School-Id": schoolB, "X-School": "hilltop" }
  });
  assert.equal(created.status, 201);
  const owner = await app.pool.query("SELECT school_id FROM students WHERE id = $1", [created.body.student.id]);
  assert.notEqual(owner.rows[0].school_id, schoolB);
  assert.equal((await as(p.bAdmin, "GET", "/api/students")).body.students.length, 4);
});
 
test("route files never touch the database or a school id directly", async () => {
  const folder = new URL("../src/routes/", import.meta.url);
  const files = (await readdir(folder)).filter((name) => name.endsWith(".js"));
  assert.ok(files.length >= 8);
  for (const file of files) {
    const text = await readFile(new URL(file, folder), "utf-8");
    assert.doesNotMatch(text, /\bpool\b/, file + " must not use the database pool");
    assert.doesNotMatch(text, /school_id|schoolId/, file + " must not handle a school id");
    assert.doesNotMatch(text, /\b(SELECT|INSERT INTO|DELETE FROM)\b/, file + " must not contain SQL");
  }
});
 
test("the database itself refuses data that mixes two schools", async () => {
  const schools = (await app.pool.query("SELECT id, slug FROM schools")).rows;
  const idA = schools.find((s) => s.slug === "my-school").id;
  const idB = schools.find((s) => s.slug === "hilltop").id;
  const one = async (sql, params) => (await app.pool.query(sql, params)).rows[0].id;
  const subjectA = await one("SELECT id FROM subjects WHERE school_id = $1 LIMIT 1", [idA]);
  const subjectB = await one("SELECT id FROM subjects WHERE school_id = $1 LIMIT 1", [idB]);
  const termA = await one("SELECT id FROM terms WHERE school_id = $1", [idA]);
  const termB = await one("SELECT id FROM terms WHERE school_id = $1", [idB]);
  const classA = await one("SELECT id FROM classes WHERE school_id = $1 LIMIT 1", [idA]);
  const teacherA = await one("SELECT id FROM users WHERE email = 'ada@myschool.test'");
  const parentB = await one("SELECT id FROM users WHERE email = 'ali@hilltop.test'");
  const q = (sql, params) => assert.rejects(() => app.pool.query(sql, params));
 
  // scores: a student, subject or term from the other school
  const score = "INSERT INTO scores (school_id, student_id, subject_id, term_id, value) VALUES ($1, $2, $3, $4, 50)";
  await q(score, [idA, "h1", subjectA, termA]);
  await q(score, [idA, "s1", subjectB, termA]);
  await q(score, [idA, "s1", subjectA, termB]);
  // parent links
  await q("INSERT INTO parent_students (school_id, parent_id, student_id) VALUES ($1, $2, $3)", [idB, parentB, "s1"]);
  // enrolments
  await q("INSERT INTO enrollments (school_id, term_id, student_id, class_id) VALUES ($1, $2, $3, $4)", [idA, termA, "h1", classA]);
  await q("INSERT INTO enrollments (school_id, term_id, student_id, class_id) VALUES ($1, $2, $3, $4)", [idB, termB, "h1", classA]);
  // teaching assignments
  await q("INSERT INTO teaching_assignments (school_id, teacher_id, class_id, subject_id) VALUES ($1, $2, $3, $4)", [idB, teacherA, classA, subjectB]);
  // attendance
  await q("INSERT INTO attendance (school_id, student_id, att_date, status) VALUES ($1, $2, '2026-02-10', 'present')", [idA, "h1"]);
  // an announcement written by a user from another school
  await q("INSERT INTO announcements (school_id, author_id, audience, title, body) VALUES ($1, $2, 'everyone', 't', 'b')", [idA, parentB]);
});
 
test("the database refuses bad attendance and notices on its own", async () => {
  const idA = (await app.pool.query("SELECT id FROM schools WHERE slug = 'my-school'")).rows[0].id;
  const q = (sql, params) => assert.rejects(() => app.pool.query(sql, params));
  await q("INSERT INTO attendance (school_id, student_id, att_date, status) VALUES ($1, 's1', '2026-02-10', 'asleep')", [idA]);
  await app.pool.query("INSERT INTO attendance (school_id, student_id, att_date, status) VALUES ($1, 's1', '2026-02-10', 'present')", [idA]);
  await q("INSERT INTO attendance (school_id, student_id, att_date, status) VALUES ($1, 's1', '2026-02-10', 'late')", [idA]); // one per day
  await q("INSERT INTO announcements (school_id, audience, title, body) VALUES ($1, 'nobody', 't', 'b')", [idA]);
  await q("INSERT INTO announcements (school_id, audience, title, body) VALUES ($1, 'everyone', '   ', 'b')", [idA]);
});
 
test("deleting a school removes everything it owns and leaves other schools untouched", async () => {
  const idOf = async (slug) => (await app.pool.query("SELECT id FROM schools WHERE slug = $1", [slug])).rows[0].id;
  const schoolA = await idOf("my-school");
  const schoolB = await idOf("hilltop");
  await as(p.bTeacher, "PUT", "/api/classes/" + grade5 + "/attendance", {
    date: "2026-02-10", marks: [{ studentId: "h1", status: "present" }]
  });
  await as(p.bAdmin, "POST", "/api/announcements", { title: "t", body: "b", audience: "everyone" });
 
  const tables = ["students", "scores", "users", "subjects", "terms", "classes", "enrollments",
    "teaching_assignments", "attendance", "announcements", "parent_students"];
  const count = async (table, schoolId) =>
    Number((await app.pool.query("SELECT COUNT(*) AS n FROM " + table + " WHERE school_id = $1", [schoolId])).rows[0].n);
 
  const beforeA = {};
  for (const table of tables) {
    beforeA[table] = await count(table, schoolA);
    assert.ok((await count(table, schoolB)) > 0, table + " should have data before");
  }
 
  assert.equal(await deleteSchool(app.pool, "hilltop"), true);
 
  for (const table of tables) {
    assert.equal(await count(table, schoolB), 0, table + " should be empty after");
    assert.equal(await count(table, schoolA), beforeA[table], table + " of the other school must not change");
  }
  assert.equal((await as(p.bAdmin, "GET", "/api/auth/me")).status, 401);
  assert.equal(await deleteSchool(app.pool, "hilltop"), false);
});