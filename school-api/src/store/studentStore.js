// The data layer for students and scores, for MANY schools.
//
// You never call these functions directly on the store. You first ask for a
// version of the store that is LOCKED to one school:
//
//     const students = studentStore.forSchool(schoolId);
//     await students.listStudents();   // only ever returns that school's students
//
// The school id is baked in, so no route can forget to filter by school.
export function createStudentStore({ pool }) {
  // Each school's current term and subject list, loaded once and remembered
  const contexts = new Map(); // schoolId -> Promise
 
  async function readContext(schoolId) {
    const school = await pool.query("SELECT id, name FROM schools WHERE id = $1", [schoolId]);
    if (school.rows.length === 0) {
      throw new Error("School not found");
    }
 
    const term = await pool.query(
      "SELECT id, name FROM terms WHERE school_id = $1 AND is_current = true",
      [schoolId]
    );
    if (term.rows.length === 0) {
      throw new Error("This school has no current term.");
    }
 
    const subjects = await pool.query(
      "SELECT id FROM subjects WHERE school_id = $1 ORDER BY sort_order",
      [schoolId]
    );
 
    return {
      name: school.rows[0].name,
      termId: term.rows[0].id,
      termName: term.rows[0].name,
      subjectIds: subjects.rows.map((row) => row.id) // in display order
    };
  }
 
  function loadContext(schoolId) {
    if (!contexts.has(schoolId)) {
      const promise = readContext(schoolId).catch((error) => {
        contexts.delete(schoolId); // allow a retry after a failure
        throw error;
      });
      contexts.set(schoolId, promise);
    }
    return contexts.get(schoolId);
  }
 
  // Run several queries as ONE unit: all succeed, or none do
  async function inTransaction(work) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
 
  function forSchool(schoolId) {
    if (typeof schoolId !== "string" || schoolId === "") {
      throw new Error("A school id is required");
    }
 
    // Insert a score for every subject, or update it if it already exists
    async function writeScores(client, ctx, studentId, scores) {
      for (let i = 0; i < ctx.subjectIds.length; i++) {
        await client.query(
          "INSERT INTO scores (school_id, student_id, subject_id, term_id, value) " +
            "VALUES ($1, $2, $3, $4, $5) " +
            "ON CONFLICT (student_id, subject_id, term_id) " +
            "DO UPDATE SET value = EXCLUDED.value",
          [schoolId, studentId, ctx.subjectIds[i], ctx.termId, scores[i]]
        );
      }
    }
 
    async function getSchool() {
      const ctx = await loadContext(schoolId);
      return { name: ctx.name, term: ctx.termName };
    }
 
    async function listStudents() {
      const ctx = await loadContext(schoolId);
      const result = await pool.query(
        "SELECT s.id, s.full_name, sc.subject_id, sc.value " +
          "FROM students s " +
          "LEFT JOIN scores sc ON sc.student_id = s.id AND sc.term_id = $2 " +
          "WHERE s.school_id = $1 " +
          "ORDER BY s.created_at, s.id",
        [schoolId, ctx.termId]
      );
 
      // One row per score. Fold them into one object per student.
      const students = new Map();
      for (const row of result.rows) {
        if (!students.has(row.id)) {
          students.set(row.id, {
            id: row.id,
            name: row.full_name,
            scores: ctx.subjectIds.map(() => 0)
          });
        }
        const position = ctx.subjectIds.indexOf(row.subject_id);
        if (position !== -1) {
          students.get(row.id).scores[position] = row.value;
        }
      }
      return [...students.values()];
    }
 
    async function createStudent({ name, scores }) {
      const ctx = await loadContext(schoolId);
      return inTransaction(async (client) => {
        const created = await client.query(
          "INSERT INTO students (school_id, full_name) VALUES ($1, $2) RETURNING id",
          [schoolId, name]
        );
        const id = created.rows[0].id;
        await writeScores(client, ctx, id, scores);
        return { id, name, scores };
      });
    }
 
    async function updateStudent(id, { name, scores }) {
      const ctx = await loadContext(schoolId);
      return inTransaction(async (client) => {
        const updated = await client.query(
          "UPDATE students SET full_name = $1 WHERE id = $2 AND school_id = $3",
          [name, id, schoolId]
        );
        if (updated.rowCount === 0) return null;
        await writeScores(client, ctx, id, scores);
        return { id, name, scores };
      });
    }
 
    async function deleteStudent(id) {
      await loadContext(schoolId);
      const result = await pool.query(
        "DELETE FROM students WHERE id = $1 AND school_id = $2",
        [id, schoolId]
      );
      return result.rowCount > 0;
    }
 
    return { getSchool, listStudents, createStudent, updateStudent, deleteStudent };
  }
 
  // Call this after changing a school's subjects or terms
  function forget(schoolId) {
    contexts.delete(schoolId);
  }
 
  return { forSchool, forget };
}