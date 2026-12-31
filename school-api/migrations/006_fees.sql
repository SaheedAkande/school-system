-- 006_fees.sql: the fees ledger and payments.
-- MONEY RULE: every amount is a whole number of the SMALLEST unit
-- (cents, kobo, pence...), stored as BIGINT. Never a decimal.
 
ALTER TABLE schools ADD COLUMN currency TEXT NOT NULL DEFAULT 'USD';
 
-- Numbers that only go up, per school (used for receipt numbers)
CREATE TABLE counters (
  school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name      TEXT NOT NULL,
  value     BIGINT NOT NULL DEFAULT 0,
  CONSTRAINT counters_pk PRIMARY KEY (school_id, name)
);
 
-- What the school charges: "Tuition", "Exam fee"... for a term, for one class or all
CREATE TABLE fee_items (
  id           TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  school_id    TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  term_id      TEXT NOT NULL,
  class_id     TEXT,
  name         TEXT NOT NULL CHECK (length(trim(name)) > 0),
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  CONSTRAINT fee_items_pk PRIMARY KEY (id),
  CONSTRAINT fee_items_unique_name UNIQUE (school_id, term_id, name),
  CONSTRAINT fee_items_term_fk FOREIGN KEY (term_id, school_id)
    REFERENCES terms (id, school_id) ON DELETE CASCADE,
  CONSTRAINT fee_items_class_fk FOREIGN KEY (class_id, school_id)
    REFERENCES classes (id, school_id)
);
 
CREATE UNIQUE INDEX fee_items_id_school_idx ON fee_items (id, school_id);
 
-- Money coming in, from the office or online
CREATE TABLE payments (
  id              TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  school_id       TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id      TEXT NOT NULL,
  amount_minor    BIGINT NOT NULL CHECK (amount_minor > 0),
  method          TEXT NOT NULL CHECK (method IN ('online', 'cash', 'bank_transfer')),
  status          TEXT NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed')),
  reference       TEXT NOT NULL,
  receipt_no      BIGINT,
  note            TEXT,
  idempotency_key TEXT,
  created_by      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  confirmed_at    TIMESTAMPTZ,
  CONSTRAINT payments_pk PRIMARY KEY (id),
  CONSTRAINT payments_reference_unique UNIQUE (reference),
  CONSTRAINT payments_receipt_needs_success CHECK (receipt_no IS NULL OR status = 'succeeded'),
  CONSTRAINT payments_student_fk FOREIGN KEY (student_id, school_id)
    REFERENCES students (id, school_id),
  CONSTRAINT payments_creator_fk FOREIGN KEY (created_by, school_id)
    REFERENCES users (id, school_id)
);
 
CREATE UNIQUE INDEX payments_id_school_idx ON payments (id, school_id);
CREATE UNIQUE INDEX payments_receipt_idx ON payments (school_id, receipt_no) WHERE receipt_no IS NOT NULL;
CREATE UNIQUE INDEX payments_idempotency_idx ON payments (school_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX payments_student_idx ON payments (student_id);
 
-- The ledger: one row per change to what a student owes.
-- Positive = they owe more. Negative = they owe less.
-- NOTHING is ever updated or deleted. Mistakes are fixed by a new REVERSAL row.
CREATE TABLE ledger_entries (
  id           TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  school_id    TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id   TEXT NOT NULL,
  term_id      TEXT,
  kind         TEXT NOT NULL CHECK (kind IN ('charge', 'payment', 'adjustment', 'reversal')),
  amount_minor BIGINT NOT NULL CHECK (amount_minor <> 0),
  description  TEXT NOT NULL,
  fee_item_id  TEXT,
  payment_id   TEXT,
  reverses_id  TEXT,
  created_by   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ledger_pk PRIMARY KEY (id),
  CONSTRAINT ledger_id_school_unique UNIQUE (id, school_id),
  CONSTRAINT ledger_charge_positive CHECK (kind <> 'charge' OR amount_minor > 0),
  CONSTRAINT ledger_payment_negative CHECK (kind <> 'payment' OR amount_minor < 0),
  CONSTRAINT ledger_reversal_links CHECK ((kind = 'reversal') = (reverses_id IS NOT NULL)),
  CONSTRAINT ledger_student_fk FOREIGN KEY (student_id, school_id)
    REFERENCES students (id, school_id),
  CONSTRAINT ledger_term_fk FOREIGN KEY (term_id, school_id)
    REFERENCES terms (id, school_id),
  CONSTRAINT ledger_fee_fk FOREIGN KEY (fee_item_id, school_id)
    REFERENCES fee_items (id, school_id),
  CONSTRAINT ledger_payment_fk FOREIGN KEY (payment_id, school_id)
    REFERENCES payments (id, school_id),
  CONSTRAINT ledger_reverses_fk FOREIGN KEY (reverses_id, school_id)
    REFERENCES ledger_entries (id, school_id),
  CONSTRAINT ledger_creator_fk FOREIGN KEY (created_by, school_id)
    REFERENCES users (id, school_id)
);
 
-- A student is charged each fee item once. A payment becomes ONE ledger entry.
-- An entry can be reversed only once. The database enforces all three.
CREATE UNIQUE INDEX ledger_one_charge_idx ON ledger_entries (student_id, fee_item_id)
  WHERE kind = 'charge' AND fee_item_id IS NOT NULL;
CREATE UNIQUE INDEX ledger_one_entry_per_payment_idx ON ledger_entries (payment_id)
  WHERE payment_id IS NOT NULL;
CREATE UNIQUE INDEX ledger_one_reversal_idx ON ledger_entries (reverses_id)
  WHERE reverses_id IS NOT NULL;
CREATE INDEX ledger_student_idx ON ledger_entries (student_id, created_at);
 
-- Every message a payment provider sends us, kept once. A repeat is recognised and ignored.
CREATE TABLE payment_events (
  id          TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  provider    TEXT NOT NULL,
  event_id    TEXT NOT NULL,
  school_id   TEXT REFERENCES schools(id) ON DELETE CASCADE,
  payment_id  TEXT,
  outcome     TEXT NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT payment_events_unique UNIQUE (provider, event_id)
);