-- 007_notifications_live.sql: messages (email, SMS) and live classes.
 
-- A phone number, in international form such as +14155550123. Optional.
ALTER TABLE users ADD COLUMN phone TEXT;
 
-- Who has said yes or no to which channel. No row means "use the default":
-- email is ON by default, SMS is OFF until the person turns it on.
CREATE TABLE notification_prefs (
  school_id  TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL,
  channel    TEXT NOT NULL CHECK (channel IN ('email', 'sms')),
  enabled    BOOLEAN NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT notification_prefs_pk PRIMARY KEY (user_id, channel),
  CONSTRAINT notification_prefs_user_fk FOREIGN KEY (user_id, school_id)
    REFERENCES users (id, school_id) ON DELETE CASCADE
);
 
-- The OUTBOX: every message waiting to be sent, being sent, or already sent.
-- The app only ever adds rows here. A separate worker does the actual sending.
CREATE TABLE notifications (
  id                  TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  school_id           TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  user_id             TEXT NOT NULL,
  channel             TEXT NOT NULL CHECK (channel IN ('email', 'sms')),
  kind                TEXT NOT NULL,
  to_address          TEXT NOT NULL,
  subject             TEXT,
  body                TEXT NOT NULL CHECK (length(trim(body)) > 0),
  status              TEXT NOT NULL CHECK (status IN ('queued', 'sending', 'sent', 'failed')),
  attempts            INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at     TIMESTAMPTZ NOT NULL,
  locked_until        TIMESTAMPTZ,
  last_error          TEXT,
  provider_message_id TEXT,
  dedupe_key          TEXT NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at             TIMESTAMPTZ,
  -- the SAME message can only be queued once per channel
  CONSTRAINT notifications_dedupe UNIQUE (school_id, channel, dedupe_key),
  CONSTRAINT notifications_user_fk FOREIGN KEY (user_id, school_id)
    REFERENCES users (id, school_id) ON DELETE CASCADE
);
 
CREATE INDEX notifications_due_idx ON notifications (status, next_attempt_at);
 
-- Live classes: a scheduled video lesson for a class
CREATE TABLE live_classes (
  id               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  school_id        TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  class_id         TEXT NOT NULL,
  teacher_id       TEXT NOT NULL,
  title            TEXT NOT NULL CHECK (length(trim(title)) > 0),
  starts_at        TIMESTAMPTZ NOT NULL,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 5 AND 240),
  status           TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'cancelled')),
  room_id          TEXT NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT live_classes_room_unique UNIQUE (room_id),
  CONSTRAINT live_classes_class_fk FOREIGN KEY (class_id, school_id)
    REFERENCES classes (id, school_id) ON DELETE CASCADE,
  CONSTRAINT live_classes_teacher_fk FOREIGN KEY (teacher_id, school_id)
    REFERENCES users (id, school_id) ON DELETE CASCADE
);
 
CREATE INDEX live_classes_start_idx ON live_classes (school_id, starts_at);