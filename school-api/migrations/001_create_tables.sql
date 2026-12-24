-- 001_create_tables.sql: the core school tables
 
CREATE TABLE schools (
  id         TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name       TEXT NOT NULL,
  slug       TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
 
CREATE TABLE terms (
  id         TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  school_id  TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  is_current BOOLEAN NOT NULL DEFAULT false,
  UNIQUE (school_id, name)
);
 
-- A school may have only ONE current term
CREATE UNIQUE INDEX one_current_term_per_school
  ON terms (school_id) WHERE is_current;
 
CREATE TABLE classes (
  id        TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name      TEXT NOT NULL,
  UNIQUE (school_id, name)
);
 
CREATE TABLE subjects (
  id         TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  school_id  TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  UNIQUE (school_id, name),
  UNIQUE (school_id, sort_order)
);
 
CREATE TABLE students (
  id         TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  school_id  TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  class_id   TEXT REFERENCES classes(id) ON DELETE SET NULL,
  full_name  TEXT NOT NULL CHECK (length(trim(full_name)) > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
 
CREATE INDEX students_school_idx ON students (school_id);
 
CREATE TABLE scores (
  id         TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  term_id    TEXT NOT NULL REFERENCES terms(id) ON DELETE CASCADE,
  value      INTEGER NOT NULL CHECK (value BETWEEN 0 AND 100),
  UNIQUE (student_id, subject_id, term_id)
);
 
CREATE INDEX scores_student_idx ON scores (student_id);