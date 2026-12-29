-- 004_tenancy.sql: make it impossible for data to point across schools
--
-- Part 1: every parent table gets a unique (id, school_id) pair, so that other
-- tables can point at "this student, IN THIS SCHOOL".
 
CREATE UNIQUE INDEX students_id_school_idx ON students (id, school_id);
CREATE UNIQUE INDEX subjects_id_school_idx ON subjects (id, school_id);
CREATE UNIQUE INDEX terms_id_school_idx    ON terms (id, school_id);
CREATE UNIQUE INDEX users_id_school_idx    ON users (id, school_id);
 
-- Part 2: rebuild scores. It now carries its own school_id, and each foreign
-- key includes it, so a score can only join a student, subject and term
-- that all belong to the SAME school.
 
CREATE TABLE scores_new (
  id         TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  school_id  TEXT NOT NULL,
  student_id TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  term_id    TEXT NOT NULL,
  value      INTEGER NOT NULL CHECK (value BETWEEN 0 AND 100),
  CONSTRAINT scores_id_pk PRIMARY KEY (id),
  CONSTRAINT scores_one_per_term UNIQUE (student_id, subject_id, term_id),
  CONSTRAINT scores_student_fk FOREIGN KEY (student_id, school_id)
    REFERENCES students (id, school_id) ON DELETE CASCADE,
  CONSTRAINT scores_subject_fk FOREIGN KEY (subject_id, school_id)
    REFERENCES subjects (id, school_id),
  CONSTRAINT scores_term_fk FOREIGN KEY (term_id, school_id)
    REFERENCES terms (id, school_id) ON DELETE CASCADE
);
 
INSERT INTO scores_new (id, school_id, student_id, subject_id, term_id, value)
SELECT sc.id, st.school_id, sc.student_id, sc.subject_id, sc.term_id, sc.value
FROM scores sc
JOIN students st ON st.id = sc.student_id;
 
DROP TABLE scores;
ALTER TABLE scores_new RENAME TO scores;
CREATE INDEX scores_student_idx ON scores (student_id);
 
-- Part 3: the same for the parent-to-child links
 
CREATE TABLE parent_students_new (
  school_id  TEXT NOT NULL,
  parent_id  TEXT NOT NULL,
  student_id TEXT NOT NULL,
  CONSTRAINT parent_students_pk PRIMARY KEY (parent_id, student_id),
  CONSTRAINT parent_students_parent_fk FOREIGN KEY (parent_id, school_id)
    REFERENCES users (id, school_id) ON DELETE CASCADE,
  CONSTRAINT parent_students_student_fk FOREIGN KEY (student_id, school_id)
    REFERENCES students (id, school_id) ON DELETE CASCADE
);
 
INSERT INTO parent_students_new (school_id, parent_id, student_id)
SELECT u.school_id, ps.parent_id, ps.student_id
FROM parent_students ps
JOIN users u ON u.id = ps.parent_id;
 
DROP TABLE parent_students;
ALTER TABLE parent_students_new RENAME TO parent_students;