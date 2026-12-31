// Creating new schools: the tool a platform operator uses to add a customer
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createSchool, validateSlug } from "../src/db/schools.js";
import { startTestApp } from "../support/testApp.js";

let app;

before(async () => {
  app = await startTestApp();
});

after(async () => {
  await app.stop();
});

beforeEach(async () => {
  await app.reset();
});

const NEW_SCHOOL = {
  name: "Riverside School",
  slug: "riverside",
  adminName: "Sam Admin",
  adminEmail: "Sam@Riverside.example",
  adminPassword: "Temporary-Pass-123"
};

const countSchools = async () =>
  Number((await app.pool.query("SELECT COUNT(*) AS n FROM schools")).rows[0].n);

test("school codes: lowercase letters, digits and hyphens, 3 to 40 characters", () => {
  for (const good of ["riverside", "st-mary-12", "abc", "a1b"]) {
    assert.equal(validateSlug(good), "", good);
  }
  for (const bad of ["ab", "UPPER", "has space", "-leading", "trailing-", "under_score", "x".repeat(41), "", null, 42]) {
    assert.notEqual(validateSlug(bad), "", String(bad));
  }
  assert.match(validateSlug("admin"), /reserved/);
  assert.match(validateSlug("api"), /reserved/);
});

test("creating a school sets up its term, subjects and first administrator", async () => {
  const { schoolId } = await createSchool(app.pool, NEW_SCHOOL);

  const term = await app.pool.query("SELECT name, is_current FROM terms WHERE school_id = $1", [schoolId]);
  assert.equal(term.rows.length, 1);
  assert.equal(term.rows[0].name, "First Term");

  const subjects = await app.pool.query("SELECT name FROM subjects WHERE school_id = $1 ORDER BY sort_order", [schoolId]);
  assert.deepEqual(subjects.rows.map((r) => r.name), ["Maths", "English", "Science", "Social Studies", "Computer"]);

  const admin = await app.pool.query("SELECT email, role, password_hash, must_change_password FROM users WHERE school_id = $1", [schoolId]);
  assert.equal(admin.rows.length, 1);
  assert.equal(admin.rows[0].email, "sam@riverside.example"); // stored in lower case
  assert.equal(admin.rows[0].role, "admin");
  assert.ok(admin.rows[0].password_hash.startsWith("scrypt$"));
  assert.ok(Boolean(admin.rows[0].must_change_password));
});

test("a new school starts empty, and its administrator can set it up", async () => {
  await createSchool(app.pool, NEW_SCHOOL);
  const sam = await app.login("sam@riverside.example", "Temporary-Pass-123", "riverside");

  // a temporary password must be replaced first
  const blocked = await app.call("GET", "/api/students", { cookie: sam });
  assert.equal(blocked.body.code, "PASSWORD_CHANGE_REQUIRED");
  await app.call("POST", "/api/auth/change-password", {
    cookie: sam, body: { currentPassword: "Temporary-Pass-123", newPassword: "Sams-own-long-passphrase-1" }
  });

  assert.deepEqual((await app.as(sam, "GET", "/api/students")).body.students, []);
  assert.deepEqual((await app.as(sam, "GET", "/api/school")).body.school, { name: "Riverside School", term: "First Term", currency: "USD" });
  assert.equal((await app.as(sam, "GET", "/api/subjects")).body.subjects.length, 5);
  assert.equal((await app.as(sam, "GET", "/api/classes")).body.classes.length, 0);

  const cls = await app.as(sam, "POST", "/api/classes", { name: "Grade 1" });
  const pupil = await app.as(sam, "POST", "/api/students", { name: "First Pupil", classId: cls.body.class.id });
  assert.equal(pupil.status, 201);
  assert.equal(pupil.body.student.className, "Grade 1");

  const board = await app.as(sam, "GET", "/api/classes/" + cls.body.class.id + "/broadsheet");
  assert.equal(board.body.classSize, 1);
  assert.equal(board.body.students[0].position, null); // no scores entered yet
  assert.equal((await app.as(sam, "GET", "/api/users")).body.users.length, 1);

  // the other school never noticed
  const other = await app.login("admin@myschool.test", "ChangeMe-Admin-1", "my-school");
  assert.equal((await app.as(other, "GET", "/api/students")).body.students.length, 8);
});

test("a school code that is already taken is refused, and nothing is half-created", async () => {
  await createSchool(app.pool, NEW_SCHOOL);
  const before = await countSchools();
  await assert.rejects(() => createSchool(app.pool, { ...NEW_SCHOOL, name: "Copycat" }), /already exists/);
  assert.equal(await countSchools(), before);
});

test("bad input is refused before anything is created", async () => {
  const before = await countSchools();
  const bad = [
    { ...NEW_SCHOOL, name: "  " },
    { ...NEW_SCHOOL, slug: "Bad Code" },
    { ...NEW_SCHOOL, slug: "admin" },
    { ...NEW_SCHOOL, adminName: "" },
    { ...NEW_SCHOOL, adminEmail: "not-an-email" },
    { ...NEW_SCHOOL, adminPassword: "short" }
  ];
  for (const input of bad) {
    await assert.rejects(() => createSchool(app.pool, input), undefined, JSON.stringify(input));
  }
  assert.equal(await countSchools(), before);
});