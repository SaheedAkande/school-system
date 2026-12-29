import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createStudentStore } from "../src/store/studentStore.js";
import { createSchoolStore } from "../src/store/schoolStore.js";
import { config } from "../src/config.js";
import { createTestPool, resetAndSeed } from "../support/testDb.js";
 
let pool;
 
before(async () => {
  pool = await createTestPool();
});
 
after(async () => {
  await pool.end();
});
 
// Every test starts from the same clean, seeded database
beforeEach(async () => {
  await resetAndSeed(pool);
});
 
// A store locked to one school, found by its code
async function storeFor(slug = config.demoSchoolSlug) {
  const school = await createSchoolStore({ pool }).findBySlug(slug);
  return createStudentStore({ pool }).forSchool(school.id);
}

test("the store starts with the 8 seed students and their scores", async () => {
  const students = await (await storeFor()).listStudents();

  assert.equal(students.length, 8);

  const amina = students.find((s) => s.id === "s1");

  assert.equal(amina.name, "Amina Khan");

  assert.deepEqual(amina.scores, [78, 65, 82, 70, 90]);
});

test("getSchool returns the school name and current term", async () => {
  const school = await (await storeFor()).getSchool();

  assert.deepEqual(school, { name: "My School", term: "First Term" });
});

test("changes are saved, and a brand new store sees them", async () => {
  await (await storeFor()).createStudent({
    name: "Ada Lovelace",
    scores: [90, 90, 90, 90, 90]
  });

  const students = await (await storeFor()).listStudents();

  assert.equal(students.length, 9);

  assert.ok(students.some((s) => s.name === "Ada Lovelace"));
});

test("update and delete report whether the student existed", async () => {
  const store = await storeFor();

  const updated = await store.updateStudent("s1", {
    name: "Amina K.",
    scores: [1, 2, 3, 4, 5]
  });

  assert.equal(updated.name, "Amina K.");

  assert.equal(
    await store.updateStudent("missing", { name: "x", scores: [] }),
    null
  );

  const students = await store.listStudents();

  assert.deepEqual(students.find((s) => s.id === "s1").scores, [1, 2, 3, 4, 5]);

  assert.equal(await store.deleteStudent("s1"), true);

  assert.equal(await store.deleteStudent("s1"), false);
});

test("a store for a school that does not exist refuses to work", async () => {
  const store = createStudentStore({ pool }).forSchool("no-such-school-id");
  await assert.rejects(() => store.listStudents(), /not found/);
});
 
test("a store cannot be created without a school id", () => {
  assert.throws(() => createStudentStore({ pool }).forSchool(""), /school id is required/);
  assert.throws(() => createStudentStore({ pool }).forSchool(undefined), /school id is required/);
});

test("one school can never see or delete another school's students", async () => {
  // Create a second school with one student, directly in the database

  const other = await pool.query(
    "INSERT INTO schools (name, slug) VALUES ($1, $2) RETURNING id",
    ["Other School", "other-school"]
  );

  await pool.query(
    "INSERT INTO students (id, school_id, full_name) VALUES ($1, $2, $3)",
    ["x1", other.rows[0].id, "Outsider"]
  );

  const store = await storeFor();

  const students = await store.listStudents();

  assert.equal(students.length, 8);

  assert.ok(!students.some((s) => s.name === "Outsider"));

  assert.equal(await store.deleteStudent("x1"), false);

  assert.equal(
    await store.updateStudent("x1", {
      name: "Hacked",
      scores: [1, 1, 1, 1, 1]
    }),
    null
  );

  const still = await pool.query("SELECT full_name FROM students WHERE id = 'x1'");

  assert.equal(still.rows[0].full_name, "Outsider");
});

test("a failed create leaves nothing half-saved (transaction)", async () => {
  const store = await storeFor();

  // 101 breaks the CHECK rule on scores, AFTER the student row was inserted

  await assert.rejects(() =>
    store.createStudent({
      name: "Half Saved",
      scores: [50, 50, 101, 50, 50]
    })
  );

  const students = await store.listStudents();

  assert.equal(students.length, 8);

  assert.ok(!students.some((s) => s.name === "Half Saved"));
});
