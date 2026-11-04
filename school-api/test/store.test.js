import { test } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import { createStudentStore } from "../src/store/studentStore.js";
import { config } from "../src/config.js";

async function withTempStore(run) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "school-store-"));
  const dbPath = path.join(dir, "db.json");
  try {
    await run(dbPath);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("a new store starts from the seed data", async () => {
  await withTempStore(async (dbPath) => {
    const store = createStudentStore({ dbPath, seedPath: config.seedPath });
    const students = await store.listStudents();
    assert.equal(students.length, 8);
  });
});

test("changes are saved and survive a restart", async () => {
  await withTempStore(async (dbPath) => {
    const first = createStudentStore({ dbPath, seedPath: config.seedPath });
    await first.createStudent({ name: "Ada Lovelace", scores: [90, 90, 90, 90, 90] });

    // A brand new store reading the same file simulates restarting the server
    const second = createStudentStore({ dbPath, seedPath: config.seedPath });
    const students = await second.listStudents();
    assert.equal(students.length, 9);
    assert.ok(students.some((s) => s.name === "Ada Lovelace"));
  });
});

test("update and delete report whether the student existed", async () => {
  await withTempStore(async (dbPath) => {
    const store = createStudentStore({ dbPath, seedPath: config.seedPath });

    const updated = await store.updateStudent("s1", { name: "Amina K.", scores: [1, 2, 3, 4, 5] });
    assert.equal(updated.name, "Amina K.");
    assert.equal(await store.updateStudent("missing", { name: "x", scores: [] }), null);

    assert.equal(await store.deleteStudent("s1"), true);
    assert.equal(await store.deleteStudent("s1"), false);
  });
});
