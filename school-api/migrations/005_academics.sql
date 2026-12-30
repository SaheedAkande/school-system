-- 005_academics.sql: classes with members, teaching assignments, attendance,
-- announcements. Every new table carries school_id and uses composite foreign
-- keys, so none of it can ever point across schools.
 
ALTER TABLE terms ADD COLUMN start_date DATE;
ALTER TABLE terms ADD COLUMN end_date DATE;
 
CREATE UNIQUE INDEX classes_id_school_idx ON classes (id, school_id);
 
-- Which class a student is in, TERM BY TERM
CREATE TABLE enrollments (
  school_id  TEXT NOT NULL,
  term_id    TEXT NOT NULL,
  student_id TEXT NOT NULL,
  class_id   TEXT NOT NULL,
  CONSTRAINT enrollments_pk PRIMARY KEY (term_id, student_id),
  CONSTRAINT enrollments_term_fk FOREIGN KEY (term_id, school_id)
    REFERENCES terms (id, school_id) ON DELETE CASCADE,
  CONSTRAINT enrollments_student_fk FOREIGN KEY (student_id, school_id)
    REFERENCES students (id, school_id) ON DELETE CASCADE,
  CONSTRAINT enrollments_class_fk FOREIGN KEY (class_id, school_id)
    REFERENCES classes (id, school_id)
);
 
CREATE INDEX enrollments_class_idx ON enrollments (class_id);
 
-- Which teacher teaches which subject to which class
CREATE TABLE teaching_assignments (
  school_id  TEXT NOT NULL,
  teacher_id TEXT NOT NULL,
  class_id   TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  CONSTRAINT teaching_pk PRIMARY KEY (teacher_id, class_id, subject_id),
  CONSTRAINT teaching_teacher_fk FOREIGN KEY (teacher_id, school_id)
    REFERENCES users (id, school_id) ON DELETE CASCADE,
  CONSTRAINT teaching_class_fk FOREIGN KEY (class_id, school_id)
    REFERENCES classes (id, school_id) ON DELETE CASCADE,
  CONSTRAINT teaching_subject_fk FOREIGN KEY (subject_id, school_id)
    REFERENCES subjects (id, school_id) ON DELETE CASCADE
);
 
CREATE INDEX teaching_class_idx ON teaching_assignments (class_id);
 
-- One attendance mark per student per day
CREATE TABLE attendance (
  id         TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  school_id  TEXT NOT NULL,
  student_id TEXT NOT NULL,
  att_date   DATE NOT NULL,
  status     TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late', 'excused')),
  marked_by  TEXT,
  CONSTRAINT attendance_pk PRIMARY KEY (id),
  CONSTRAINT attendance_one_per_day UNIQUE (student_id, att_date),
  CONSTRAINT attendance_student_fk FOREIGN KEY (student_id, school_id)
    REFERENCES students (id, school_id) ON DELETE CASCADE,
  CONSTRAINT attendance_marker_fk FOREIGN KEY (marked_by, school_id)
    REFERENCES users (id, school_id)
);
 
CREATE INDEX attendance_date_idx ON attendance (school_id, att_date);
 
-- News and notices, shown to the audience they are written for
CREATE TABLE announcements (
  id         TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  school_id  TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  author_id  TEXT,
  audience   TEXT NOT NULL CHECK (audience IN ('everyone', 'staff', 'parents', 'students')),
  title      TEXT NOT NULL CHECK (length(trim(title)) > 0),
  body       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT announcements_pk PRIMARY KEY (id),
  CONSTRAINT announcements_author_fk FOREIGN KEY (author_id, school_id)
    REFERENCES users (id, school_id)
);
 
CREATE INDEX announcements_school_idx ON announcements (school_id, created_at);