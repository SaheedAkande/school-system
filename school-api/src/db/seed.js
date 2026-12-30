import { readFile } from "node:fs/promises";
import { DEFAULT_SUBJECTS } from "../lib/defaults.js";
 
// Loads the starting school, term, subjects, students and scores.
// Does nothing (and returns false) if the school already exists.
export async function seedDatabase(pool, { seedPath, schoolSlug }) {
  const seed = JSON.parse(await readFile(seedPath, "utf-8"));
 
  const existing = await pool.query("SELECT id FROM schools WHERE slug = $1", [schoolSlug]);
  if (existing.rows.length > 0) return false;
 
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
 
    const school = await client.query(
      "INSERT INTO schools (name, slug) VALUES ($1, $2) RETURNING id",
      [seed.school.name, schoolSlug]
    );
    const schoolId = school.rows[0].id;
 
    const term = await client.query(
      "INSERT INTO terms (school_id, name, is_current) VALUES ($1, $2, true) RETURNING id",
      [schoolId, seed.school.term]
    );
    const termId = term.rows[0].id;
 
    const subjectIds = [];
    for (let i = 0; i < DEFAULT_SUBJECTS.length; i++) {
  const subject = await client.query(
    "INSERT INTO subjects (school_id, name, sort_order) VALUES ($1, $2, $3) RETURNING id",
    [schoolId, DEFAULT_SUBJECTS[i], i + 1]
  );
      subjectIds.push(subject.rows[0].id);
    }
 
    for (const student of seed.students) {
      await client.query(
        "INSERT INTO students (id, school_id, full_name) VALUES ($1, $2, $3)",
        [student.id, schoolId, student.name]
      );
      for (let i = 0; i < subjectIds.length; i++) {
        await client.query(
  "INSERT INTO scores (school_id, student_id, subject_id, term_id, value) VALUES ($1, $2, $3, $4, $5)",
  [schoolId, student.id, subjectIds[i], termId, student.scores[i]]
);
      }
    }
 
    // Two classes: the first four students in 6A, the next four in 6B
const classNames = ["Grade 6A", "Grade 6B"];
const classIds = [];

for (const className of classNames) {
  const cls = await client.query(
    "INSERT INTO classes (school_id, name) VALUES ($1, $2) RETURNING id",
    [schoolId, className]
  );
  classIds.push(cls.rows[0].id);
}

for (let i = 0; i < seed.students.length; i++) {
  await client.query(
    "INSERT INTO enrollments (school_id, term_id, student_id, class_id) VALUES ($1, $2, $3, $4)",
    [schoolId, termId, seed.students[i].id, classIds[i < 4 ? 0 : 1]]
  );
}
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}