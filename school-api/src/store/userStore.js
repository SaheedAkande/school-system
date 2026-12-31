// The data layer for people: users, their links to students, and logins.
//
// Like the student store, it is used through a version LOCKED to one school:
//     const users = userStore.forSchool(schoolId);
// The only exception is getByIdUnscoped, used by the session check to find out
// WHICH school a signed-in person belongs to. Its name says what it is.
export function createUserStore({ pool }) {
  // The password hash is NEVER selected here, so it cannot leak by accident
  const USER_SELECT =
    "SELECT u.id, u.school_id, u.name, u.email, u.role, u.is_active, u.must_change_password, " +
    "u.student_id, u.last_login_at, s.name AS school_name, s.slug AS school_slug, s.currency AS school_currency " +
    "FROM users u JOIN schools s ON s.id = u.school_id ";
 
  function toUser(row, childIds) {
    return {
      id: row.id,
      schoolId: row.school_id,
      school: { name: row.school_name, slug: row.school_slug, currency: row.school_currency },
      name: row.name,
      email: row.email,
      role: row.role,
      isActive: Boolean(row.is_active),
      mustChangePassword: Boolean(row.must_change_password),
      studentId: row.student_id ?? null,
      childIds,
      lastLoginAt: row.last_login_at ?? null
    };
  }
 
  async function childIdsOf(userId) {
    const result = await pool.query(
      "SELECT student_id FROM parent_students WHERE parent_id = $1 ORDER BY student_id",
      [userId]
    );
    return result.rows.map((row) => row.student_id);
  }
 
  async function withChildren(row) {
    const childIds = row.role === "parent" ? await childIdsOf(row.id) : [];
    return toUser(row, childIds);
  }
 
  // Used on every request, to turn a session into a person AND a school.
  // It is deliberately not limited to one school: it decides which school.
  async function getByIdUnscoped(id) {
    const result = await pool.query(USER_SELECT + "WHERE u.id = $1", [id]);
    return result.rows[0] ? withChildren(result.rows[0]) : null;
  }
 
  function forSchool(schoolId) {
    if (typeof schoolId !== "string" || schoolId === "") {
      throw new Error("A school id is required");
    }
 
    // Used only by the login and change-password routes: the one place a hash is read
    async function findLogin(where, value) {
      const result = await pool.query(
        "SELECT id, password_hash, is_active FROM users WHERE school_id = $1 AND " + where,
        [schoolId, value]
      );
      const row = result.rows[0];
      if (!row) return null;
      return { id: row.id, passwordHash: row.password_hash, isActive: Boolean(row.is_active) };
    }
 
    const findLoginByEmail = (email) => findLogin("lower(email) = lower($2)", email.trim());
    const findLoginById = (id) => findLogin("id = $2", id);
 
    async function getById(id) {
      const result = await pool.query(USER_SELECT + "WHERE u.id = $1 AND u.school_id = $2", [id, schoolId]);
      return result.rows[0] ? withChildren(result.rows[0]) : null;
    }
 
    async function list() {
      const result = await pool.query(
        USER_SELECT + "WHERE u.school_id = $1 ORDER BY u.role, u.name",
        [schoolId]
      );
      return result.rows.map((row) => toUser(row, []));
    }
 
    async function emailExists(email) {
      return (await findLoginByEmail(email)) !== null;
    }
 
    // Is this student in THIS school? (A user may only be linked to our own students.)
    async function studentExists(studentId) {
      const result = await pool.query(
        "SELECT id FROM students WHERE id = $1 AND school_id = $2",
        [studentId, schoolId]
      );
      return result.rows.length > 0;
    }
 
    async function create({ name, email, role, passwordHash, mustChangePassword, studentId }) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const created = await client.query(
          "INSERT INTO users (school_id, name, email, role, password_hash, must_change_password, student_id) " +
            "VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id",
          [schoolId, name, email, role, passwordHash, Boolean(mustChangePassword), role === "student" ? studentId : null]
        );
        const id = created.rows[0].id;
        if (role === "parent" && studentId) {
          await client.query(
            "INSERT INTO parent_students (school_id, parent_id, student_id) VALUES ($1, $2, $3)",
            [schoolId, id, studentId]
          );
        }
        await client.query("COMMIT");
        return id;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    }
 
    async function setActive(id, active) {
      const result = await pool.query(
        "UPDATE users SET is_active = $1 WHERE id = $2 AND school_id = $3",
        [Boolean(active), id, schoolId]
      );
      return result.rowCount > 0;
    }
 
    async function setPassword(id, passwordHash, mustChangePassword) {
      await pool.query(
        "UPDATE users SET password_hash = $1, must_change_password = $2 WHERE id = $3 AND school_id = $4",
        [passwordHash, Boolean(mustChangePassword), id, schoolId]
      );
    }
 
    async function markLogin(id) {
      await pool.query(
        "UPDATE users SET last_login_at = now() WHERE id = $1 AND school_id = $2",
        [id, schoolId]
      );
    }
 
    async function addChild(parentId, studentId) {
      await pool.query(
        "INSERT INTO parent_students (school_id, parent_id, student_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
        [schoolId, parentId, studentId]
      );
    }
 
    return {
      findLoginByEmail, findLoginById, getById, list, emailExists,
      studentExists, create, setActive, setPassword, markLogin, addChild
    };
  }
 
  return { forSchool, getByIdUnscoped };
}