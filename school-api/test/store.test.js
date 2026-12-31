// The data layer on its own, without the web server
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createStores } from "../src/store/index.js";
import { createTestPool, resetAndSeed } from "../support/testDb.js";
 
let pool;
let stores;
let schoolId;
 
before(async () => {
  pool = await createTestPool();
});
 
after(async () => {
  await pool.end();
});
 
// Every test starts from the same clean, seeded database
beforeEach(async () => {
  await resetAndSeed(pool);
  stores = createStores(pool);
  schoolId = (await stores.schoolStore.findBySlug("my-school")).id;
});
 
test("a school can be found by its code, in any letter case", async () => {
  assert.equal((await stores.schoolStore.findBySlug("  MY-School ")).name, "My School");
  assert.equal(await stores.schoolStore.findBySlug("nowhere"), null);
  assert.equal(await stores.schoolStore.findBySlug(["my-school"]), null);
});
 
test("a store cannot be created without a school id", () => {
  for (const make of ["studentStore", "academicStore", "scoreStore", "attendanceStore", "announcementStore", "userStore"]) {
    assert.throws(() => stores[make].forSchool(""), /school id is required/, make);
    assert.throws(() => stores[make].forSchool(undefined), /school id is required/, make);
  }
});
 
test("the student store lists, creates, renames and removes", async () => {
  const students = stores.studentStore.forSchool(schoolId);
  assert.equal((await students.list()).length, 8);
 
  const made = await students.create("Ada Lovelace");
  assert.equal((await students.get(made.id)).name, "Ada Lovelace");
  assert.equal(await students.rename(made.id, "Ada King"), true);
  assert.equal(await students.rename("missing", "x"), false);
  assert.equal(await students.remove(made.id), "deleted");
  assert.equal(await students.remove(made.id), "not-found");
});
 
test("a store for a school that has nothing in it finds nothing", async () => {
  const empty = stores.studentStore.forSchool("no-such-school-id");
  assert.deepEqual(await empty.list(), []);
  assert.equal(await empty.get("s1"), null);
  assert.equal(await empty.remove("s1"), "not-found");;
});
 
test("class scores come back with one score per subject, and null for a missing one", async () => {
  const academics = stores.academicStore.forSchool(schoolId);
  const scores = stores.scoreStore.forSchool(schoolId);
  const term = await academics.getCurrentTerm();
  const sixA = (await academics.listClasses()).find((c) => c.name === "Grade 6A");
 
  const data = await scores.classScores(sixA.id, term.id);
  assert.equal(data.subjects.length, 5);
  assert.equal(data.students.length, 4);
  assert.deepEqual(data.students.find((s) => s.id === "s1").scores, [78, 65, 82, 70, 90]);
 
  await scores.saveSheet(data.subjects[2].id, term.id, [{ studentId: "s1", value: null }]);
  const again = await scores.classScores(sixA.id, term.id);
  assert.deepEqual(again.students.find((s) => s.id === "s1").scores, [78, 65, null, 70, 90]);
});
 
test("enrolling refuses a student, class or term from another school", async () => {
  const other = await pool.query("INSERT INTO schools (name, slug) VALUES ('Other', 'other') RETURNING id");
  const academics = stores.academicStore.forSchool(schoolId);
  const term = await academics.getCurrentTerm();
  const sixA = (await academics.listClasses()).find((c) => c.name === "Grade 6A");
 
  const foreign = stores.academicStore.forSchool(other.rows[0].id);
  assert.equal(await foreign.enroll("s1", sixA.id, term.id), false); // none of the three is theirs
  assert.equal(await academics.enroll("s1", sixA.id, term.id), true);
});
 
test("setting the current term leaves exactly one current term", async () => {
  const academics = stores.academicStore.forSchool(schoolId);
  const second = await academics.createTerm({ name: "Second Term" });
  assert.equal(await academics.setCurrentTerm(second.id), true);
  assert.equal(await academics.setCurrentTerm("missing"), false);
 
  const terms = await academics.listTerms();
  assert.equal(terms.filter((t) => t.isCurrent).length, 1);
  assert.equal((await academics.getCurrentTerm()).name, "Second Term");
});