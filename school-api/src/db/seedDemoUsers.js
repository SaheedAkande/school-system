import { hashPassword } from "../auth/passwords.js";
 
// Accounts for trying the system on YOUR laptop. The passwords are public
// (they are printed in the handout), so NEVER create these on a real server.
export const DEMO_USERS = [
  { name: "Grace Admin",   email: "admin@myschool.test",   role: "admin",   password: "ChangeMe-Admin-1" },
  { name: "Ada Teacher",   email: "ada@myschool.test",     role: "teacher", password: "ChangeMe-Teacher-1" },
  { name: "Mrs Khan",      email: "khan@myschool.test",    role: "parent",  password: "ChangeMe-Parent-1",  studentId: "s1" },
  { name: "Amina Khan",    email: "amina@myschool.test",   role: "student", password: "ChangeMe-Student-1", studentId: "s1" }
];
 
export async function seedDemoUsers(pool, { schoolSlug }) {
  const school = await pool.query("SELECT id FROM schools WHERE slug = $1", [schoolSlug]);
  if (school.rows.length === 0) {
    throw new Error("Seed the school first: npm run seed");
  }
  const schoolId = school.rows[0].id;
  let created = 0;
 
  for (const user of DEMO_USERS) {
    const passwordHash = await hashPassword(user.password);
    const result = await pool.query(
      "INSERT INTO users (school_id, name, email, role, password_hash, student_id) " +
        "VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING RETURNING id",
      [schoolId, user.name, user.email, user.role, passwordHash, user.role === "student" ? user.studentId : null]
    );
    if (result.rows.length === 0) continue; // already existed
 
    created += 1;
    if (user.role === "parent") {
      await pool.query(
  "INSERT INTO parent_students (school_id, parent_id, student_id) VALUES ($1, $2, $3)",
  [schoolId, result.rows[0].id, user.studentId]
);
    }
  }
  return created;
}