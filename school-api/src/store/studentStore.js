// The data layer, now backed by PostgreSQL.
// The functions it offers are EXACTLY the same as the old JSON-file store,
// so no other file in the API has to change.
export function createStudentStore({ pool, schoolSlug }) {
  let ready = null;
  let schoolId = null;
  let schoolName = "";
  let termId = null;
  let termName = "";
  let subjectIds = []; // subject ids in display order
 
  // Look up the school, its current term and its subjects, once
  async function load() {
    const school = await pool.query("SELECT id, name FROM schools WHERE slug = $1", [schoolSlug]);
    if (school.rows.length === 0) {
      throw new Error('School "' + schoolSlug + '" not found. Run: npm run seed');
    }
    schoolId = school.rows[0].id;
    schoolName = school.rows[0].name;
 
    const term = await pool.query(
      "SELECT id, name FROM terms WHERE school_id = $1 AND is_current = true",
      [schoolId]
    );
    if (term.rows.length === 0) {
      throw new Error("This school has no current term.");
    }
    termId = term.rows[0].id;
    termName = term.rows[0].name;
 
    const subjects = await pool.query(
      "SELECT id FROM subjects WHERE school_id = $1 ORDER BY sort_order",
      [schoolId]
    );
    subjectIds = subjects.rows.map((row) => row.id);
  }
 
  function init() {
    if (!ready) {
      ready = load().catch((error) => {
        ready = null; // allow a retry after a failure
        throw error;
      });
    }
    return ready;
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
 
  // Insert a score for every subject, or update it if it already exists
  async function writeScores(client, studentId, scores) {
    for (let i = 0; i < subjectIds.length; i++) {
      await client.query(
        "INSERT INTO scores (student_id, subject_id, term_id, value) " +
          "VALUES ($1, $2, $3, $4) " +
          "ON CONFLICT (student_id, subject_id, term_id) " +
          "DO UPDATE SET value = EXCLUDED.value",
        [studentId, subjectIds[i], termId, scores[i]]
      );
    }
  }
 
  async function getSchool() {
    await init();
    return { name: schoolName, term: termName };
  }
 
  async function listStudents() {
    await init();
    const result = await pool.query(
      "SELECT s.id, s.full_name, sc.subject_id, sc.value " +
        "FROM students s " +
        "LEFT JOIN scores sc ON sc.student_id = s.id AND sc.term_id = $2 " +
        "WHERE s.school_id = $1 " +
        "ORDER BY s.created_at, s.id",
      [schoolId, termId]
    );
 
    // The query returns one row per score. Fold them into one object per student.
    const students = new Map();
    for (const row of result.rows) {
      if (!students.has(row.id)) {
        students.set(row.id, {
          id: row.id,
          name: row.full_name,
          scores: subjectIds.map(() => 0)
        });
      }
      const position = subjectIds.indexOf(row.subject_id);
      if (position !== -1) {
        students.get(row.id).scores[position] = row.value;
      }
    }
    return [...students.values()];
  }
 
  async function createStudent({ name, scores }) {
    await init();
    return inTransaction(async (client) => {
      const created = await client.query(
        "INSERT INTO students (school_id, full_name) VALUES ($1, $2) RETURNING id",
        [schoolId, name]
      );
      const id = created.rows[0].id;
      await writeScores(client, id, scores);
      return { id, name, scores };
    });
  }
 
  async function updateStudent(id, { name, scores }) {
    await init();
    return inTransaction(async (client) => {
      const updated = await client.query(
        "UPDATE students SET full_name = $1 WHERE id = $2 AND school_id = $3",
        [name, id, schoolId]
      );
      if (updated.rowCount === 0) return null;
      await writeScores(client, id, scores);
      return { id, name, scores };
    });
  }
 
  async function deleteStudent(id) {
    await init();
    const result = await pool.query(
      "DELETE FROM students WHERE id = $1 AND school_id = $2",
      [id, schoolId]
    );
    return result.rowCount > 0;
  }
 
  return { init, getSchool, listStudents, createStudent, updateStudent, deleteStudent };
}