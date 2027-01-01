// Scheduled live (video) lessons. The room id is a secret: it is stored here but
// never sent to a browser in a list. It only appears inside a join link, given
// to people who are allowed in, at the right time.
export function createLiveClassStore({ pool }) {
  const iso = (value) => new Date(value).toISOString();
 
  const toLive = (r) => ({
    id: r.id,
    classId: r.class_id,
    className: r.class_name,
    teacherId: r.teacher_id,
    teacherName: r.teacher_name,
    title: r.title,
    startsAt: iso(r.starts_at),
    durationMinutes: Number(r.duration_minutes),
    status: r.status,
    roomId: r.room_id
  });
 
  const SELECT =
    "SELECT lc.id, lc.school_id, lc.class_id, lc.teacher_id, lc.title, lc.starts_at, lc.duration_minutes, lc.status, lc.room_id, " +
    "c.name AS class_name, u.name AS teacher_name FROM live_classes lc " +
    "JOIN classes c ON c.id = lc.class_id AND c.school_id = lc.school_id " +
    "JOIN users u ON u.id = lc.teacher_id AND u.school_id = lc.school_id ";
 
  // SYSTEM use (the reminder job): scheduled classes starting between two moments, in ANY school
  async function dueSoonUnscoped(fromTime, untilTime) {
    const result = await pool.query(
      SELECT + "WHERE lc.status = 'scheduled' AND lc.starts_at > $1 AND lc.starts_at <= $2 ORDER BY lc.starts_at",
      [iso(fromTime), iso(untilTime)]
    );
    return result.rows.map((r) => ({ schoolId: r.school_id, ...toLive(r) }));
  }
 
  function forSchool(schoolId) {
    if (typeof schoolId !== "string" || schoolId === "") {
      throw new Error("A school id is required");
    }
 
    async function get(id) {
      const result = await pool.query(SELECT + "WHERE lc.school_id = $1 AND lc.id = $2", [schoolId, id]);
      return result.rows[0] ? toLive(result.rows[0]) : null;
    }
 
    async function create({ classId, teacherId, title, startsAt, durationMinutes, roomId }) {
      const created = await pool.query(
        "INSERT INTO live_classes (school_id, class_id, teacher_id, title, starts_at, duration_minutes, room_id) " +
          "VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id",
        [schoolId, classId, teacherId, title, iso(startsAt), durationMinutes, roomId]
      );
      return get(created.rows[0].id);
    }
 
    // classIds === null means "every class" (administrators)
    async function list({ classIds, since }) {
      if (classIds !== null && classIds.length === 0) return [];
      const params = [schoolId, iso(since)];
      let where = "WHERE lc.school_id = $1 AND lc.starts_at >= $2";
      if (classIds !== null) {
        where += " AND lc.class_id IN (" + classIds.map((_, i) => "$" + (i + 3)).join(", ") + ")";
        params.push(...classIds);
      }
      const result = await pool.query(SELECT + where + " ORDER BY lc.starts_at, lc.id", params);
      return result.rows.map(toLive);
    }
 
    async function cancel(id) {
      const result = await pool.query(
        "UPDATE live_classes SET status = 'cancelled' WHERE id = $1 AND school_id = $2 AND status = 'scheduled'",
        [id, schoolId]
      );
      return result.rowCount > 0;
    }
 
    return { get, create, list, cancel };
  }
 
  return { forSchool, dueSoonUnscoped };
}