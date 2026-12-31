import { hashPassword } from "../auth/passwords.js";
import { createSchool } from "./schools.js";
 
// A SECOND school, so that you can see many schools living side by side.
// Like the other demo accounts, these passwords are public: laptop only!
export const HILLTOP = {
  name: "Hilltop Academy",
  slug: "hilltop",
  students: [
    { id: "h1", name: "Noor Ali",     scores: [70, 75, 80, 65, 72] },
    { id: "h2", name: "Carlos Diaz",  scores: [88, 92, 85, 90, 95] },
    { id: "h3", name: "Priya Shah",   scores: [55, 60, 58, 62, 50] },
    { id: "h4", name: "Tom Evans",    scores: [40, 45, 38, 50, 42] }
  ],
  users: [
    { name: "Ben Admin",   email: "admin@hilltop.test",   role: "admin",   password: "Hilltop-Admin-123" },
    { name: "Tess Teacher", email: "tess@hilltop.test",   role: "teacher", password: "Hilltop-Teacher-123" },
    { name: "Mr Ali",      email: "ali@hilltop.test",     role: "parent",  password: "Hilltop-Parent-123", studentId: "h1" }
  ]
};
 
export async function seedHilltop(pool) {
  const existing = await pool.query("SELECT id FROM schools WHERE slug = $1", [HILLTOP.slug]);
  if (existing.rows.length > 0) return false;
 
  const admin = HILLTOP.users[0];
  const { schoolId, termId, subjectIds } = await createSchool(pool, {
    name: HILLTOP.name,
    slug: HILLTOP.slug,
    currency: "GBP",
    adminName: admin.name,
    adminEmail: admin.email,
    adminPassword: admin.password,
    adminMustChangePassword: false
  });
 
  for (const student of HILLTOP.students) {
    await pool.query(
      "INSERT INTO students (id, school_id, full_name) VALUES ($1, $2, $3)",
      [student.id, schoolId, student.name]
    );
    for (let i = 0; i < subjectIds.length; i++) {
      await pool.query(
        "INSERT INTO scores (school_id, student_id, subject_id, term_id, value) VALUES ($1, $2, $3, $4, $5)",
        [schoolId, student.id, subjectIds[i], termId, student.scores[i]]
      );
    }
  }
 
    // One class for Hilltop Academy
  const cls = await pool.query(
    "INSERT INTO classes (school_id, name) VALUES ($1, $2) RETURNING id",
    [schoolId, "Grade 5"]
  );
  const classId = cls.rows[0].id;

  // Enrol all four students in Grade 5
  for (const student of HILLTOP.students) {
    await pool.query(
      "INSERT INTO enrollments (school_id, term_id, student_id, class_id) VALUES ($1, $2, $3, $4)",
      [schoolId, termId, student.id, classId]
    );
  }
  for (const user of HILLTOP.users.slice(1)) {
    const created = await pool.query(
      "INSERT INTO users (school_id, name, email, role, password_hash) VALUES ($1, $2, $3, $4, $5) RETURNING id",
      [schoolId, user.name, user.email, user.role, await hashPassword(user.password)]
    );
    if (user.role === "parent") {
      await pool.query(
        "INSERT INTO parent_students (school_id, parent_id, student_id) VALUES ($1, $2, $3)",
        [schoolId, created.rows[0].id, user.studentId]
      );
    }
  }
    // Tess teaches Maths and English to Grade 5
  const tess = await pool.query(
    "SELECT id FROM users WHERE school_id = $1 AND email = $2",
    [schoolId, "tess@hilltop.test"]
  );

  const subjects = await pool.query(
    "SELECT id, name FROM subjects WHERE school_id = $1",
    [schoolId]
  );

  if (tess.rows.length > 0) {
    for (const subjectName of ["Maths", "English"]) {
      const subject = subjects.rows.find((s) => s.name === subjectName);
      if (!subject) continue;

      await pool.query(
        "INSERT INTO teaching_assignments (school_id, teacher_id, class_id, subject_id) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING",
        [schoolId, tess.rows[0].id, classId, subject.id]
      );
    }
  }
  return true;
}