
import { hashPassword } from "../auth/passwords.js";

// Accounts for trying the system on YOUR laptop. The passwords are public
// (they are printed in the handout), so NEVER create these on a real server.

export const DEMO_USERS = [
  { name: "Grace Admin",   email: "admin@myschool.test",   role: "admin",   password: "ChangeMe-Admin-1" },
  { name: "Ada Teacher",   email: "ada@myschool.test",    role: "teacher", password: "ChangeMe-Teacher-1" },
  { name: "Tom Teacher",   email: "tom@myschool.test",    role: "teacher", password: "ChangeMe-Teacher-2" },
  { name: "Mrs Khan",      email: "khan@myschool.test",   role: "parent",  password: "ChangeMe-Parent-1", studentId: "s1" },
  { name: "Amina Khan",    email: "amina@myschool.test",  role: "student", password: "ChangeMe-Student-1", studentId: "s1" }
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

  // Ada teaches every subject to Grade 6A. Tom teaches only Maths and English to 6B.
  const classes = await pool.query("SELECT id, name FROM classes WHERE school_id = $1", [schoolId]);
  const subjects = await pool.query("SELECT id, name FROM subjects WHERE school_id = $1", [schoolId]);
  const classId = (name) => classes.rows.find((c) => c.name === name)?.id;
  const teacherId = async (email) =>
    (await pool.query("SELECT id FROM users WHERE school_id = $1 AND email = $2", [schoolId, email])).rows[0]?.id;
  const plan = [
    ["ada@myschool.test", "Grade 6A", subjects.rows.map((s) => s.name)],
    ["tom@myschool.test", "Grade 6B", ["Maths", "English"]]
  ];
  for (const [email, className, subjectNames] of plan) {
    const tid = await teacherId(email);
    if (!tid || !classId(className)) continue;
    for (const subjectName of subjectNames) {
      const subject = subjects.rows.find((s) => s.name === subjectName);
      if (!subject) continue;
      await pool.query(
        "INSERT INTO teaching_assignments (school_id, teacher_id, class_id, subject_id) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING",
        [schoolId, tid, classId(className), subject.id]
      );
    }
  }

  // One welcome notice, from the administrator
  const admin = await teacherId("admin@myschool.test");
  const existing = await pool.query("SELECT id FROM announcements WHERE school_id = $1", [schoolId]);
  if (admin && existing.rows.length === 0) {
    await pool.query(
      "INSERT INTO announcements (school_id, author_id, audience, title, body) VALUES ($1, $2, 'everyone', $3, $4)",
      [schoolId, admin, "Welcome to the new term", "Classes begin on Monday. Please check the notice board regularly."]
    );
  }
  return created;
}
