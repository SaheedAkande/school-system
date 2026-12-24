-- 002_create_users.sql: people who sign in, and the parent-child links
 
CREATE TABLE users (
  id         TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  school_id  TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  role       TEXT NOT NULL CHECK (role IN ('admin', 'teacher', 'parent', 'student')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
 
-- One email per school, ignoring upper or lower case
CREATE UNIQUE INDEX users_school_email_idx ON users (school_id, lower(email));
 
CREATE TABLE parent_students (
  parent_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  PRIMARY KEY (parent_id, student_id)
);