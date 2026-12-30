// Attendance: one mark per student per day.
// Dates travel as plain text like "2026-10-14". (The database DATE type is
// turned into text in the query, so time zones can never shift a date.)
export function createAttendanceStore({ pool }) {
  function forSchool(schoolId) {
    if (typeof schoolId !== "string" || schoolId === "") {
      throw new Error("A school id is required");
    }
 
    // The class register for one day: every member, with their mark (or null)
    async function register(classId, termId, date) {
      const result = await pool.query(
        "SELECT st.id, st.full_name, a.status " +
          "FROM enrollments e " +
          "JOIN students st ON st.id = e.student_id AND st.school_id = e.school_id " +
          "LEFT JOIN attendance a ON a.student_id = st.id AND a.school_id = e.school_id AND a.att_date = $4 " +
          "WHERE e.school_id = $1 AND e.class_id = $2 AND e.term_id = $3 ORDER BY st.full_name, st.id",
        [schoolId, classId, termId, date]
      );
      return result.rows.map((r) => ({ studentId: r.id, name: r.full_name, status: r.status ?? null }));
    }
 
    async function saveRegister(date, marks, markedBy) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        for (const { studentId, status } of marks) {
          await client.query(
            "INSERT INTO attendance (school_id, student_id, att_date, status, marked_by) VALUES ($1, $2, $3, $4, $5) " +
              "ON CONFLICT (student_id, att_date) DO UPDATE SET status = EXCLUDED.status, marked_by = EXCLUDED.marked_by",
            [schoolId, studentId, date, status, markedBy]
          );
        }
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    }
 
    // Counts for one student, optionally only between two dates (a term)
    async function summary(studentId, { startDate, endDate } = {}) {
      let sql = "SELECT status, COUNT(*) AS n FROM attendance WHERE school_id = $1 AND student_id = $2";
      const params = [schoolId, studentId];
      if (startDate && endDate) {
        sql += " AND att_date >= $3 AND att_date <= $4";
        params.push(startDate, endDate);
      }
      const result = await pool.query(sql + " GROUP BY status", params);
 
      const counts = { present: 0, absent: 0, late: 0, excused: 0 };
      for (const row of result.rows) counts[row.status] = Number(row.n);
      return { ...counts, total: counts.present + counts.absent + counts.late + counts.excused };
    }
 
    return { register, saveRegister, summary };
  }
 
  return { forSchool };
}