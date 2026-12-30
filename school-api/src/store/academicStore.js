// Subjects, terms, classes, who is in which class, and who teaches what.
export function createAcademicStore({ pool }) {
  function forSchool(schoolId) {
    if (typeof schoolId !== "string" || schoolId === "") {
      throw new Error("A school id is required");
    }
 
    const one = async (sql, params) => (await pool.query(sql, params)).rows[0] ?? null;
 
    // ---------- subjects ----------
    async function listSubjects() {
      const result = await pool.query(
        "SELECT id, name, sort_order FROM subjects WHERE school_id = $1 ORDER BY sort_order",
        [schoolId]
      );
      return result.rows.map((r) => ({ id: r.id, name: r.name }));
    }
 
    async function createSubject(name) {
      const next = await one(
        "SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM subjects WHERE school_id = $1",
        [schoolId]
      );
      const created = await pool.query(
        "INSERT INTO subjects (school_id, name, sort_order) VALUES ($1, $2, $3) RETURNING id",
        [schoolId, name, Number(next.n)]
      );
      return { id: created.rows[0].id, name };
    }
 
    async function renameSubject(id, name) {
      const result = await pool.query(
        "UPDATE subjects SET name = $1 WHERE id = $2 AND school_id = $3",
        [name, id, schoolId]
      );
      return result.rowCount > 0;
    }
 
    // Returns "deleted", "not-found" or "in-use" (scores already exist for it)
    async function deleteSubject(id) {
      const used = await one(
        "SELECT COUNT(*) AS n FROM scores WHERE subject_id = $1 AND school_id = $2",
        [id, schoolId]
      );
      if (Number(used.n) > 0) return "in-use";
      const result = await pool.query(
        "DELETE FROM subjects WHERE id = $1 AND school_id = $2",
        [id, schoolId]
      );
      return result.rowCount > 0 ? "deleted" : "not-found";
    }
 
    // ---------- terms ----------
    const toTerm = (r) => ({
      id: r.id,
      name: r.name,
      isCurrent: Boolean(r.is_current),
      startDate: r.start_date ?? null,
      endDate: r.end_date ?? null
    });
    const TERM_SELECT =
      "SELECT id, name, is_current, CAST(start_date AS TEXT) AS start_date, CAST(end_date AS TEXT) AS end_date FROM terms ";
 
    async function listTerms() {
      const result = await pool.query(
        TERM_SELECT + "WHERE school_id = $1 ORDER BY COALESCE(CAST(start_date AS TEXT), '9999'), name",
        [schoolId]
      );
      return result.rows.map(toTerm);
    }
 
    async function getTerm(id) {
      const row = await one(TERM_SELECT + "WHERE id = $1 AND school_id = $2", [id, schoolId]);
      return row ? toTerm(row) : null;
    }
 
    async function getCurrentTerm() {
      const row = await one(TERM_SELECT + "WHERE school_id = $1 AND is_current = true", [schoolId]);
      return row ? toTerm(row) : null;
    }
 
    async function createTerm({ name, startDate, endDate }) {
      const created = await pool.query(
        "INSERT INTO terms (school_id, name, is_current, start_date, end_date) VALUES ($1, $2, false, $3, $4) RETURNING id",
        [schoolId, name, startDate ?? null, endDate ?? null]
      );
      return getTerm(created.rows[0].id);
    }
 
    // Only ONE term is current: switch the old one off and the new one on, together
    async function setCurrentTerm(id) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("UPDATE terms SET is_current = false WHERE school_id = $1", [schoolId]);
        const result = await client.query(
          "UPDATE terms SET is_current = true WHERE id = $1 AND school_id = $2",
          [id, schoolId]
        );
        if (result.rowCount === 0) {
          await client.query("ROLLBACK");
          return false;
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
 
    // ---------- classes ----------
    async function listClasses() {
      const result = await pool.query(
        "SELECT id, name FROM classes WHERE school_id = $1 ORDER BY name",
        [schoolId]
      );
      return result.rows.map((r) => ({ id: r.id, name: r.name }));
    }
 
    async function getClass(id) {
      return one("SELECT id, name FROM classes WHERE id = $1 AND school_id = $2", [id, schoolId]);
    }
 
    async function createClass(name) {
      const created = await pool.query(
        "INSERT INTO classes (school_id, name) VALUES ($1, $2) RETURNING id",
        [schoolId, name]
      );
      return { id: created.rows[0].id, name };
    }
 
    // Returns "deleted", "not-found" or "in-use" (students are still in it)
    async function deleteClass(id) {
      const members = await one(
        "SELECT COUNT(*) AS n FROM enrollments WHERE class_id = $1 AND school_id = $2",
        [id, schoolId]
      );
      if (Number(members.n) > 0) return "in-use";
      const result = await pool.query("DELETE FROM classes WHERE id = $1 AND school_id = $2", [id, schoolId]);
      return result.rowCount > 0 ? "deleted" : "not-found";
    }
 
    // ---------- who is in which class (per term) ----------
    // Puts a student in a class for a term, or moves them. Returns false if any
    // of the three does not belong to this school.
    async function enroll(studentId, classId, termId) {
      const student = await one("SELECT id FROM students WHERE id = $1 AND school_id = $2", [studentId, schoolId]);
      const cls = await getClass(classId);
      const term = await getTerm(termId);
      if (!student || !cls || !term) return false;
      await pool.query(
        "INSERT INTO enrollments (school_id, term_id, student_id, class_id) VALUES ($1, $2, $3, $4) " +
          "ON CONFLICT (term_id, student_id) DO UPDATE SET class_id = EXCLUDED.class_id",
        [schoolId, termId, studentId, classId]
      );
      return true;
    }
 
    async function unenroll(studentId, termId) {
      const result = await pool.query(
        "DELETE FROM enrollments WHERE student_id = $1 AND term_id = $2 AND school_id = $3",
        [studentId, termId, schoolId]
      );
      return result.rowCount > 0;
    }
 
    async function classMembers(classId, termId) {
      const result = await pool.query(
        "SELECT st.id, st.full_name FROM enrollments e " +
          "JOIN students st ON st.id = e.student_id AND st.school_id = e.school_id " +
          "WHERE e.school_id = $1 AND e.class_id = $2 AND e.term_id = $3 ORDER BY st.full_name, st.id",
        [schoolId, classId, termId]
      );
      return result.rows.map((r) => ({ id: r.id, name: r.full_name }));
    }
 
    // The class a student is in during a term, or null
    async function classOfStudent(studentId, termId) {
      return one(
        "SELECT c.id, c.name FROM enrollments e JOIN classes c ON c.id = e.class_id AND c.school_id = e.school_id " +
          "WHERE e.school_id = $1 AND e.student_id = $2 AND e.term_id = $3",
        [schoolId, studentId, termId]
      );
    }
 
    // ---------- who teaches what ----------
    async function listAssignments(classId) {
      const result = await pool.query(
        "SELECT ta.teacher_id, u.name AS teacher_name, ta.subject_id, s.name AS subject_name " +
          "FROM teaching_assignments ta " +
          "JOIN users u ON u.id = ta.teacher_id AND u.school_id = ta.school_id " +
          "JOIN subjects s ON s.id = ta.subject_id AND s.school_id = ta.school_id " +
          "WHERE ta.school_id = $1 AND ta.class_id = $2 ORDER BY u.name, s.sort_order",
        [schoolId, classId]
      );
      return result.rows.map((r) => ({
        teacherId: r.teacher_id,
        teacherName: r.teacher_name,
        subjectId: r.subject_id,
        subjectName: r.subject_name
      }));
    }
 
    // Returns false unless the teacher, class and subject all belong to this school
    async function assign(classId, teacherId, subjectId) {
      const teacher = await one(
        "SELECT id FROM users WHERE id = $1 AND school_id = $2 AND role = 'teacher'",
        [teacherId, schoolId]
      );
      const cls = await getClass(classId);
      const subject = await one("SELECT id FROM subjects WHERE id = $1 AND school_id = $2", [subjectId, schoolId]);
      if (!teacher || !cls || !subject) return false;
      await pool.query(
        "INSERT INTO teaching_assignments (school_id, teacher_id, class_id, subject_id) " +
          "VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING",
        [schoolId, teacherId, classId, subjectId]
      );
      return true;
    }
 
    async function unassign(classId, teacherId, subjectId) {
      const result = await pool.query(
        "DELETE FROM teaching_assignments WHERE school_id = $1 AND class_id = $2 AND teacher_id = $3 AND subject_id = $4",
        [schoolId, classId, teacherId, subjectId]
      );
      return result.rowCount > 0;
    }
 
    async function teacherClassIds(teacherId) {
      const result = await pool.query(
        "SELECT DISTINCT class_id FROM teaching_assignments WHERE school_id = $1 AND teacher_id = $2",
        [schoolId, teacherId]
      );
      return result.rows.map((r) => r.class_id);
    }
 
    async function teacherSubjectIds(teacherId, classId) {
      const result = await pool.query(
        "SELECT subject_id FROM teaching_assignments WHERE school_id = $1 AND teacher_id = $2 AND class_id = $3",
        [schoolId, teacherId, classId]
      );
      return result.rows.map((r) => r.subject_id);
    }
 
    return {
      listSubjects, createSubject, renameSubject, deleteSubject,
      listTerms, getTerm, getCurrentTerm, createTerm, setCurrentTerm,
      listClasses, getClass, createClass, deleteClass,
      enroll, unenroll, classMembers, classOfStudent,
      listAssignments, assign, unassign, teacherClassIds, teacherSubjectIds
    };
  }
 
  return { forSchool };
}