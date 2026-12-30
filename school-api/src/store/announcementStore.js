// News and notices. Each one is written for an audience.
export function createAnnouncementStore({ pool }) {
  function forSchool(schoolId) {
    if (typeof schoolId !== "string" || schoolId === "") {
      throw new Error("A school id is required");
    }
 
    const toAnnouncement = (r) => ({
      id: r.id,
      title: r.title,
      body: r.body,
      audience: r.audience,
      authorName: r.author_name ?? null,
      authorId: r.author_id ?? null,
      createdAt: r.created_at
    });
 
    // Newest first, only the audiences the caller may read
    async function list(audiences) {
      const marks = audiences.map((_, i) => "$" + (i + 2)).join(", ");
      const result = await pool.query(
        "SELECT a.id, a.title, a.body, a.audience, a.author_id, a.created_at, u.name AS author_name " +
          "FROM announcements a LEFT JOIN users u ON u.id = a.author_id AND u.school_id = a.school_id " +
          "WHERE a.school_id = $1 AND a.audience IN (" + marks + ") ORDER BY a.created_at DESC, a.id",
        [schoolId, ...audiences]
      );
      return result.rows.map(toAnnouncement);
    }
 
    async function get(id) {
      const result = await pool.query(
        "SELECT a.id, a.title, a.body, a.audience, a.author_id, a.created_at, u.name AS author_name " +
          "FROM announcements a LEFT JOIN users u ON u.id = a.author_id AND u.school_id = a.school_id " +
          "WHERE a.id = $1 AND a.school_id = $2",
        [id, schoolId]
      );
      return result.rows[0] ? toAnnouncement(result.rows[0]) : null;
    }
 
    async function create({ authorId, audience, title, body }) {
      const result = await pool.query(
        "INSERT INTO announcements (school_id, author_id, audience, title, body) VALUES ($1, $2, $3, $4, $5) RETURNING id",
        [schoolId, authorId, audience, title, body]
      );
      return get(result.rows[0].id);
    }
 
    async function remove(id) {
      const result = await pool.query(
        "DELETE FROM announcements WHERE id = $1 AND school_id = $2",
        [id, schoolId]
      );
      return result.rowCount > 0;
    }
 
    return { list, get, create, remove };
  }
 
  return { forSchool };
}