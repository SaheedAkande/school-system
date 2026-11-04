import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

// The "repository": the only place that knows how students are stored.
// In Volume 5 we replace the inside of this file with a real database.
export function createStudentStore({ dbPath, seedPath }) {
  let data = null;
  let writeQueue = Promise.resolve();

  // Load db.json. On the very first run it does not exist, so copy the seed.
  async function init() {
    if (data) return;
    try {
      data = JSON.parse(await readFile(dbPath, "utf-8"));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      data = JSON.parse(await readFile(seedPath, "utf-8"));
      await save();
    }
  }

  // Writes happen one after another, never at the same time.
  // We write to a temporary file first, then rename it, so a crash
  // in the middle of a write cannot leave a half-written db.json.
  function save() {
    const snapshot = JSON.stringify(data, null, 2);
    writeQueue = writeQueue.catch(() => {}).then(async () => {
      await mkdir(path.dirname(dbPath), { recursive: true });
      const tempPath = dbPath + ".tmp";
      await writeFile(tempPath, snapshot);
      await rename(tempPath, dbPath);
    });
    return writeQueue;
  }

  async function getSchool() {
    await init();
    return structuredClone(data.school);
  }

  async function listStudents() {
    await init();
    return structuredClone(data.students);
  }

  async function createStudent({ name, scores }) {
    await init();
    const student = { id: randomUUID(), name, scores };
    data.students.push(student);
    await save();
    return structuredClone(student);
  }

  async function updateStudent(id, { name, scores }) {
    await init();
    const student = data.students.find((s) => s.id === id);
    if (!student) return null;
    student.name = name;
    student.scores = scores;
    await save();
    return structuredClone(student);
  }

  async function deleteStudent(id) {
    await init();
    const index = data.students.findIndex((s) => s.id === id);
    if (index === -1) return false;
    data.students.splice(index, 1);
    await save();
    return true;
  }

  return { init, getSchool, listStudents, createStudent, updateStudent, deleteStudent };
}
