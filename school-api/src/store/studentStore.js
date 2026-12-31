// The data layer for students themselves (names and records).
// Scores, classes and attendance have their own stores.
// Like every store, it is used through a version LOCKED to one school.
export function createStudentStore({ pool }) {
  function forSchool(schoolId) {
    if (typeof schoolId !== "string" || schoolId === "") {
      throw new Error("A school id is required");
    }

    async function get(id) {
      const result = await pool.query(
        "SELECT id, full_name FROM students WHERE id = $1 AND school_id = $2",
        [id, schoolId]
      );
      const row = result.rows[0];
      return row ? { id: row.id, name: row.full_name } : null;
    }
 
    async function list() {
      const result = await pool.query(
        "SELECT id, full_name FROM students WHERE school_id = $1 ORDER BY full_name, id",
        [schoolId]
      );
      return result.rows.map((row) => ({ id: row.id, name: row.full_name }));
    }
 
    // Every student with the class they are in for a term (or null)
    async function listWithClasses(termId) {
      const result = await pool.query(
        "SELECT st.id, st.full_name, c.id AS class_id, c.name AS class_name " +
          "FROM students st " +
          "LEFT JOIN enrollments e ON e.student_id = st.id AND e.school_id = st.school_id AND e.term_id = $2 " +
          "LEFT JOIN classes c ON c.id = e.class_id AND c.school_id = e.school_id " +
          "WHERE st.school_id = $1 ORDER BY st.full_name, st.id",
        [schoolId, termId]
      );
      return result.rows.map((r) => ({
        id: r.id,
        name: r.full_name,
        classId: r.class_id ?? null,
        className: r.class_name ?? null
      }));
    }
 
    async function create(name) {
      const result = await pool.query(
        "INSERT INTO students (school_id, full_name) VALUES ($1, $2) RETURNING id",
        [schoolId, name]
      );
      return { id: result.rows[0].id, name };
    }
 
    async function rename(id, name) {
      const result = await pool.query(
        "UPDATE students SET full_name = $1 WHERE id = $2 AND school_id = $3",
        [name, id, schoolId]
      );
      return result.rowCount > 0;
    }
 
    // Scores, attendance and enrolments disappear too (ON DELETE CASCADE)
     // Returns "deleted", "not-found" or "has-records". A student with fee records
    // (charges or payments) cannot be deleted: the school's books must stay complete.
    async function remove(id) {
      const money = await pool.query(
        "SELECT (SELECT COUNT(*) FROM ledger_entries WHERE student_id = $1 AND school_id = $2) + " +
          "(SELECT COUNT(*) FROM payments WHERE student_id = $1 AND school_id = $2) AS n",
        [id, schoolId]
      );
      if (Number(money.rows[0].n) > 0) return "has-records";
      const result = await pool.query(
        "DELETE FROM students WHERE id = $1 AND school_id = $2",
        [id, schoolId]
      );
      return result.rowCount > 0 ? "deleted" : "not-found";
    }

    return { get, list, listWithClasses, create, rename, remove };
  }

  return { forSchool };
}