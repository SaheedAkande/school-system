-- 003_auth.sql: passwords, sessions, and links from users to students
 
ALTER TABLE users ADD COLUMN password_hash TEXT;
ALTER TABLE users ADD COLUMN must_change_password BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN student_id TEXT REFERENCES students(id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN last_login_at TIMESTAMPTZ;
 
-- One row per signed-in browser. The id is a SHA-256 hash of the secret
-- token in the cookie, so a copy of this table cannot be used to sign in.
CREATE TABLE sessions (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);
 
CREATE INDEX sessions_user_idx ON sessions (user_id);