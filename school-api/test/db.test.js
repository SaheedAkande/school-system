// Tests of the database design itself: do the rules we wrote in SQL hold?
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createTestPool, resetAndSeed } from "../support/testDb.js";
 
let pool;
 
before(async () => {
  pool = await createTestPool();
});
 
after(async () => {
  await pool.end();
});
 
beforeEach(async () => {
  await resetAndSeed(pool);
});
 
async function count(sql, params) {
  const result = await pool.query(sql, params);
  return Number(result.rows[0].n);
}
 
test("a score above 100 is rejected by the database", async () => {
  await assert.rejects(() =>
    pool.query("UPDATE scores SET value = 150 WHERE student_id = 's1'")
  );
});
 
test("a negative score is rejected by the database", async () => {
  await assert.rejects(() =>
    pool.query("UPDATE scores SET value = -1 WHERE student_id = 's1'")
  );
});
 
test("a student cannot have two scores for the same subject and term", async () => {
  const row = (await pool.query(
        "SELECT school_id, subject_id, term_id FROM scores WHERE student_id = 's1' LIMIT 1"
  )).rows[0];
  await assert.rejects(() =>
    pool.query(
      "INSERT INTO scores (school_id, student_id, subject_id, term_id, value) VALUES ($1, $2, $3, $4, 50)",
[row.school_id, "s1", row.subject_id, row.term_id]
    )
  );
});
 
test("deleting a student also deletes their scores (cascade)", async () => {
  assert.equal(await count("SELECT COUNT(*) AS n FROM scores WHERE student_id = $1", ["s1"]), 5);
  await pool.query("DELETE FROM students WHERE id = 's1'");
  assert.equal(await count("SELECT COUNT(*) AS n FROM scores WHERE student_id = $1", ["s1"]), 0);
});
 
test("a subject that has scores cannot be deleted (restrict)", async () => {
  await assert.rejects(() => pool.query("DELETE FROM subjects"));
});
 
test("a score cannot point at a student that does not exist", async () => {
    const row = (await pool.query("SELECT school_id, subject_id, term_id FROM scores LIMIT 1")).rows[0];
  await assert.rejects(() =>
    pool.query(
      "INSERT INTO scores (school_id, student_id, subject_id, term_id, value) VALUES ($1, 'ghost', $2, $3, 50)",
[row.school_id, row.subject_id, row.term_id]
    )
  );
});
 
test("a school can have only one current term", async () => {
  const school = (await pool.query("SELECT id FROM schools LIMIT 1")).rows[0];
  await assert.rejects(() =>
    pool.query(
      "INSERT INTO terms (school_id, name, is_current) VALUES ($1, 'Second Term', true)",
      [school.id]
    )
  );
  // but a non-current term is fine
  await pool.query(
    "INSERT INTO terms (school_id, name, is_current) VALUES ($1, 'Second Term', false)",
    [school.id]
  );
});
 
test("a student name cannot be blank", async () => {
  const school = (await pool.query("SELECT id FROM schools LIMIT 1")).rows[0];
  await assert.rejects(() =>
    pool.query("INSERT INTO students (school_id, full_name) VALUES ($1, '   ')", [school.id])
  );
});
 
test("emails are unique per school, ignoring upper and lower case", async () => {
  const school = (await pool.query("SELECT id FROM schools LIMIT 1")).rows[0];
  await pool.query(
    "INSERT INTO users (school_id, name, email, role) VALUES ($1, 'A', 'ada@school.test', 'teacher')",
    [school.id]
  );
  await assert.rejects(() =>
    pool.query(
      "INSERT INTO users (school_id, name, email, role) VALUES ($1, 'B', 'ADA@school.test', 'admin')",
      [school.id]
    )
  );
});
 
test("a user role must be one of the four allowed roles", async () => {
  const school = (await pool.query("SELECT id FROM schools LIMIT 1")).rows[0];
  await assert.rejects(() =>
    pool.query(
      "INSERT INTO users (school_id, name, email, role) VALUES ($1, 'X', 'x@school.test', 'wizard')",
      [school.id]
    )
  );
});
 
test("a rolled-back transaction leaves no trace", async () => {
  const before = await count("SELECT COUNT(*) AS n FROM students");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM students WHERE id = 's2'");
    await client.query("ROLLBACK");
  } finally {
    client.release();
  }
  assert.equal(await count("SELECT COUNT(*) AS n FROM students"), before);
});
 
test("running the migrations twice changes nothing", async () => {
  const { migrate } = await import("../src/db/migrate.js");
  const { config } = await import("../src/config.js");
  const applied = await migrate(pool, config.migrationsDir);
  assert.deepEqual(applied, []);
});