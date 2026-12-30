// Scores: one row per student, subject and term.
export function createScoreStore({ pool }) {
  function forSchool(schoolId) {
    if (typeof schoolId !== "string" || schoolId === "") {
      throw new Error("A school id is required");
    }
 
    async function subjectsInOrder() {
      const result = await pool.query(
        "SELECT id, name FROM subjects WHERE school_id = $1 ORDER BY sort_order",
        [schoolId]
      );
      return result.rows;
    }
 
    // Everyone in a class for a term, each with one score per subject
    // (null when no score has been entered). The subjects come back in the
    // same order as the scores, so position i of a score = subject i.
    async function classScores(classId, termId) {
      const subjects = await subjectsInOrder();
      const result = await pool.query(
        "SELECT st.id, st.full_name, sc.subject_id, sc.value " +
          "FROM enrollments e " +
          "JOIN students st ON st.id = e.student_id AND st.school_id = e.school_id " +
          "LEFT JOIN scores sc ON sc.student_id = st.id AND sc.term_id = e.term_id " +
          "WHERE e.school_id = $1 AND e.class_id = $2 AND e.term_id = $3 " +
          "ORDER BY st.full_name, st.id",
        [schoolId, classId, termId]
      );
 
      const students = new Map();
      for (const row of result.rows) {
        if (!students.has(row.id)) {
          students.set(row.id, { id: row.id, name: row.full_name, scores: subjects.map(() => null) });
        }
        const position = subjects.findIndex((s) => s.id === row.subject_id);
        if (position !== -1) students.get(row.id).scores[position] = row.value;
      }
      return { subjects, students: [...students.values()] };
    }
 
    // One student's scores for a term, whether or not they are in a class
    async function studentScores(studentId, termId) {
      const subjects = await subjectsInOrder();
      const student = await pool.query(
        "SELECT id, full_name FROM students WHERE id = $1 AND school_id = $2",
        [studentId, schoolId]
      );
      if (student.rows.length === 0) return null;
 
      const result = await pool.query(
        "SELECT subject_id, value FROM scores WHERE school_id = $1 AND student_id = $2 AND term_id = $3",
        [schoolId, studentId, termId]
      );
      const scores = subjects.map(() => null);
      for (const row of result.rows) {
        const position = subjects.findIndex((s) => s.id === row.subject_id);
        if (position !== -1) scores[position] = row.value;
      }
      return { subjects, student: { id: student.rows[0].id, name: student.rows[0].full_name, scores } };
    }
 
    // The score sheet for ONE subject: every student in the class, and their score
    async function getSheet(classId, subjectId, termId) {
      const result = await pool.query(
        "SELECT st.id, st.full_name, sc.value " +
          "FROM enrollments e " +
          "JOIN students st ON st.id = e.student_id AND st.school_id = e.school_id " +
          "LEFT JOIN scores sc ON sc.student_id = st.id AND sc.subject_id = $4 AND sc.term_id = e.term_id " +
          "WHERE e.school_id = $1 AND e.class_id = $2 AND e.term_id = $3 ORDER BY st.full_name, st.id",
        [schoolId, classId, termId, subjectId]
      );
      return result.rows.map((r) => ({ studentId: r.id, name: r.full_name, value: r.value ?? null }));
    }
 
    // Save (or clear) many scores at once, as ONE unit
    async function saveSheet(subjectId, termId, entries) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        for (const { studentId, value } of entries) {
          if (value === null) {
            await client.query(
              "DELETE FROM scores WHERE school_id = $1 AND student_id = $2 AND subject_id = $3 AND term_id = $4",
              [schoolId, studentId, subjectId, termId]
            );
          } else {
            await client.query(
              "INSERT INTO scores (school_id, student_id, subject_id, term_id, value) VALUES ($1, $2, $3, $4, $5) " +
                "ON CONFLICT (student_id, subject_id, term_id) DO UPDATE SET value = EXCLUDED.value",
              [schoolId, studentId, subjectId, termId, value]
            );
          }
        }
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    }
 
    return { subjectsInOrder, classScores, studentScores, getSheet, saveSheet };
  }
 
  return { forSchool };
}