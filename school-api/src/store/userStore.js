// The data layer for people: users, their links to students, and logins.
export function createUserStore({ pool, schoolSlug }) {
  let ready = null;
  let schoolId = null;
 
  async function load() {
    const school = await pool.query("SELECT id FROM schools WHERE slug = $1", [schoolSlug]);
    if (school.rows.length === 0) {
      throw new Error('School "' + schoolSlug + '" not found. Run: npm run seed');
    }
    schoolId = school.rows[0].id;
  }
 
  function init() {
    if (!ready) {
      ready = load().catch((error) => {
        ready = null;
        throw error;
      });
    }
    return ready;
  }
 
  // The password hash is NEVER included here, so it cannot leak by accident
  function toUser(row, childIds) {
    return {
      id: row.id,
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
 
  const USER_COLUMNS =
    "id, name, email, role, is_active, must_change_password, student_id, last_login_at";
 
  async function childIdsOf(userId) {
    const result = await pool.query(
      "SELECT student_id FROM parent_students WHERE parent_id = $1 ORDER BY student_id",
      [userId]
    );
    return result.rows.map((row) => row.student_id);
  }
 
  // Used only by the login route: this is the one place a hash is read
  async function findLogin(where, value) {
    await init();
    const result = await pool.query(
      "SELECT id, password_hash, is_active FROM users WHERE school_id = $1 AND " + where,
      [schoolId, value]
    );
    const row = result.rows[0];
    if (!row) return null;
    return { id: row.id, passwordHash: row.password_hash, isActive: Boolean(row.is_active) };
  }
 
  function findLoginByEmail(email) {
    return findLogin("lower(email) = lower($2)", email.trim());
  }
 
  function findLoginById(id) {
    return findLogin("id = $2", id);
  }
 
  async function getById(id) {
    await init();
    const result = await pool.query(
      "SELECT " + USER_COLUMNS + " FROM users WHERE id = $1 AND school_id = $2",
      [id, schoolId]
    );
    const row = result.rows[0];
    if (!row) return null;
    const childIds = row.role === "parent" ? await childIdsOf(row.id) : [];
    return toUser(row, childIds);
  }
 
  async function list() {
    await init();
    const result = await pool.query(
      "SELECT " + USER_COLUMNS + " FROM users WHERE school_id = $1 ORDER BY role, name",
      [schoolId]
    );
    return result.rows.map((row) => toUser(row, []));
  }
 
  async function emailExists(email) {
    return (await findLoginByEmail(email)) !== null;
  }
 
  async function studentExists(studentId) {
    await init();
    const result = await pool.query(
      "SELECT id FROM students WHERE id = $1 AND school_id = $2",
      [studentId, schoolId]
    );
    return result.rows.length > 0;
  }
 
  async function create({ name, email, role, passwordHash, mustChangePassword, studentId }) {
    await init();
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
          "INSERT INTO parent_students (parent_id, student_id) VALUES ($1, $2)",
          [id, studentId]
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
    await init();
    const result = await pool.query(
      "UPDATE users SET is_active = $1 WHERE id = $2 AND school_id = $3",
      [Boolean(active), id, schoolId]
    );
    return result.rowCount > 0;
  }
 
  async function setPassword(id, passwordHash, mustChangePassword) {
    await init();
    await pool.query(
      "UPDATE users SET password_hash = $1, must_change_password = $2 WHERE id = $3 AND school_id = $4",
      [passwordHash, Boolean(mustChangePassword), id, schoolId]
    );
  }
 
  async function markLogin(id) {
    await init();
    await pool.query("UPDATE users SET last_login_at = now() WHERE id = $1", [id]);
  }
 
  async function addChild(parentId, studentId) {
    await init();
    await pool.query(
      "INSERT INTO parent_students (parent_id, student_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
      [parentId, studentId]
    );
  }
 
  return {
    init, findLoginByEmail, findLoginById, getById, list, emailExists,
    studentExists, create, setActive, setPassword, markLogin, addChild
  };
}