// Looking up schools. This is the one place that works BEFORE we know
// which school a request belongs to (the login screen asks for a school code).
export function createSchoolStore({ pool }) {
  return {
    async findBySlug(slug) {
      if (typeof slug !== "string") return null;
      const result = await pool.query(
        "SELECT id, name, slug FROM schools WHERE slug = $1",
        [slug.trim().toLowerCase()]
      );
      return result.rows[0] ?? null;
    }
  };
}
