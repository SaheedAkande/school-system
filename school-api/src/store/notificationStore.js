// Everything about messages: who wants what, and the outbox of messages waiting to go.
//
// Two halves:
//   forSchool(schoolId)  the school-locked half, used by routes and triggers
//   outbox               the SYSTEM half, used only by the worker. It looks at
//                        every school's due messages, because a worker has no
//                        signed-in person. Its name says so.
export function createNotificationStore({ pool }) {
  const iso = (value) => new Date(value).toISOString();
  const toBool = (value) => value === true || value === 1 || value === "t" || value === "true";
 
  // ---------- the worker's half ----------
  const outbox = {
    // Takes up to `batch` due messages and marks them "sending" in ONE statement.
    // The conditions are repeated on the outside, so if two workers race, the
    // second one finds the rows already taken and skips them.
    async claimDue({ now, batch, lockSeconds }) {
      const nowText = iso(now);
      const lockedUntil = iso(new Date(new Date(now).getTime() + lockSeconds * 1000));
      const due = "((status = 'queued' AND next_attempt_at <= $1) OR (status = 'sending' AND locked_until <= $1))";
      const result = await pool.query(
        "UPDATE notifications SET status = 'sending', attempts = attempts + 1, locked_until = $2 " +
          "WHERE id IN (SELECT id FROM notifications WHERE " + due + " ORDER BY next_attempt_at LIMIT $3) AND " + due + " " +
          "RETURNING id, school_id, user_id, channel, kind, to_address, subject, body, attempts",
        [nowText, lockedUntil, batch]
      );
      return result.rows.map((r) => ({
        id: r.id, schoolId: r.school_id, userId: r.user_id, channel: r.channel, kind: r.kind,
        to: r.to_address, subject: r.subject ?? null, body: r.body, attempts: Number(r.attempts)
      }));
    },
 
    async markSent(id, providerMessageId, now) {
      await pool.query(
        "UPDATE notifications SET status = 'sent', sent_at = $2, provider_message_id = $3, last_error = NULL, locked_until = NULL " +
          "WHERE id = $1 AND status = 'sending'",
        [id, iso(now), providerMessageId]
      );
    },
 
    async markRetry(id, error, nextAttemptAt) {
      await pool.query(
        "UPDATE notifications SET status = 'queued', last_error = $2, next_attempt_at = $3, locked_until = NULL " +
          "WHERE id = $1 AND status = 'sending'",
        [id, error, iso(nextAttemptAt)]
      );
    },
 
    async markFailed(id, error) {
      await pool.query(
        "UPDATE notifications SET status = 'failed', last_error = $2, locked_until = NULL WHERE id = $1 AND status = 'sending'",
        [id, error]
      );
    },
 
    async schoolInfo(schoolId) {
      const result = await pool.query("SELECT name, currency FROM schools WHERE id = $1", [schoolId]);
      return result.rows[0] ?? null;
    }
  };
 
  // ---------- the school-locked half ----------
  function forSchool(schoolId) {
    if (typeof schoolId !== "string" || schoolId === "") {
      throw new Error("A school id is required");
    }
    const one = async (sql, params) => (await pool.query(sql, params)).rows[0] ?? null;
 
    async function contactOf(userId) {
      const row = await one(
        "SELECT id, name, email, phone, role, is_active FROM users WHERE id = $1 AND school_id = $2",
        [userId, schoolId]
      );
      return row ? { id: row.id, name: row.name, email: row.email, phone: row.phone ?? null, role: row.role, isActive: toBool(row.is_active) } : null;
    }
 
    // email is ON unless switched off. SMS is OFF unless switched on (consent).
    async function prefsOf(userId) {
      const result = await pool.query("SELECT channel, enabled FROM notification_prefs WHERE user_id = $1 AND school_id = $2", [userId, schoolId]);
      const prefs = { email: true, sms: false };
      for (const row of result.rows) prefs[row.channel] = toBool(row.enabled);
      return prefs;
    }
 
    async function setPref(userId, channel, enabled) {
      await pool.query(
        "INSERT INTO notification_prefs (school_id, user_id, channel, enabled) VALUES ($1, $2, $3, $4) " +
          "ON CONFLICT (user_id, channel) DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now()",
        [schoolId, userId, channel, enabled]
      );
    }
 
    async function setPhone(userId, phone) {
      const result = await pool.query("UPDATE users SET phone = $3 WHERE id = $1 AND school_id = $2", [userId, schoolId, phone]);
      return result.rowCount > 0;
    }
 
    // Puts a message (per allowed channel) into the outbox. It does NOT send anything.
    // Returns { queued, duplicates, notSubscribed }.
    async function enqueue({ userId, kind, dedupeKey, email, sms, now }) {
      const result = { queued: 0, duplicates: 0, notSubscribed: 0 };
      const user = await contactOf(userId);
      if (!user || !user.isActive) return result;
      const prefs = await prefsOf(userId);
 
      const attempts = [];
      if (email) {
        if (prefs.email) attempts.push({ channel: "email", to: user.email, subject: email.subject, body: email.body });
        else result.notSubscribed += 1;
      }
      if (sms && user.phone) {
        if (prefs.sms) attempts.push({ channel: "sms", to: user.phone, subject: null, body: sms });
        else result.notSubscribed += 1;
      }
 
      for (const a of attempts) {
        const inserted = await pool.query(
          "INSERT INTO notifications (school_id, user_id, channel, kind, to_address, subject, body, status, next_attempt_at, dedupe_key) " +
            "VALUES ($1, $2, $3, $4, $5, $6, $7, 'queued', $8, $9) ON CONFLICT DO NOTHING",
          [schoolId, userId, a.channel, kind, a.to, a.subject, a.body, iso(now), dedupeKey]
        );
        if (inserted.rowCount > 0) result.queued += 1;
        else result.duplicates += 1;
      }
      return result;
    }
 
    // ---------- who should hear about something ----------
    async function parentsOfStudent(studentId) {
      const result = await pool.query(
        "SELECT u.id, u.name, u.role FROM parent_students ps JOIN users u ON u.id = ps.parent_id AND u.school_id = ps.school_id " +
          "WHERE ps.school_id = $1 AND ps.student_id = $2 AND u.is_active ORDER BY u.name",
        [schoolId, studentId]
      );
      return result.rows;
    }
 
    // The parents and the student accounts of everyone in a class for a term
    async function classRecipients(classId, termId) {
      const result = await pool.query(
        "SELECT u.id, u.name, u.role FROM enrollments e " +
          "JOIN parent_students ps ON ps.student_id = e.student_id AND ps.school_id = e.school_id " +
          "JOIN users u ON u.id = ps.parent_id AND u.school_id = ps.school_id " +
          "WHERE e.school_id = $1 AND e.class_id = $2 AND e.term_id = $3 AND u.is_active " +
          "UNION " +
          "SELECT u.id, u.name, u.role FROM enrollments e " +
          "JOIN users u ON u.student_id = e.student_id AND u.school_id = e.school_id AND u.role = 'student' " +
          "WHERE e.school_id = $1 AND e.class_id = $2 AND e.term_id = $3 AND u.is_active",
        [schoolId, classId, termId]
      );
      return result.rows;
    }
 
    const AUDIENCE_ROLES = {
      everyone: ["admin", "teacher", "parent", "student"],
      staff: ["admin", "teacher"],
      parents: ["parent"],
      students: ["student"]
    };
 
    async function usersByAudience(audience) {
      const roles = AUDIENCE_ROLES[audience] ?? [];
      if (roles.length === 0) return [];
      const marks = roles.map((_, i) => "$" + (i + 2)).join(", ");
      const result = await pool.query(
        "SELECT id, name, role FROM users WHERE school_id = $1 AND is_active AND role IN (" + marks + ") ORDER BY name",
        [schoolId, ...roles]
      );
      return result.rows;
    }
 
    // ---------- the administrator's view of the outbox ----------
    const toItem = (r) => ({
      id: r.id, channel: r.channel, kind: r.kind, to: r.to_address, subject: r.subject ?? null,
      status: r.status, attempts: Number(r.attempts), lastError: r.last_error ?? null,
      createdAt: iso(r.created_at), sentAt: r.sent_at ? iso(r.sent_at) : null, userName: r.user_name ?? null
    });
 
    async function list({ status, limit = 50 }) {
      const where = status ? " AND n.status = $2" : "";
      const params = status ? [schoolId, status, limit] : [schoolId, limit];
      const result = await pool.query(
        "SELECT n.id, n.channel, n.kind, n.to_address, n.subject, n.status, n.attempts, n.last_error, n.created_at, n.sent_at, u.name AS user_name " +
          "FROM notifications n JOIN users u ON u.id = n.user_id AND u.school_id = n.school_id " +
          "WHERE n.school_id = $1" + where + " ORDER BY n.created_at DESC, n.id LIMIT $" + params.length,
        params
      );
      return result.rows.map(toItem);
    }
 
    async function counts() {
      const result = await pool.query("SELECT status, COUNT(*) AS n FROM notifications WHERE school_id = $1 GROUP BY status", [schoolId]);
      const out = { queued: 0, sending: 0, sent: 0, failed: 0 };
      for (const row of result.rows) out[row.status] = Number(row.n);
      return out;
    }
 
    // "failed" -> "queued" again, with a fresh set of attempts. Returns "ok", "not-found" or "not-failed".
    async function retry(id, now) {
      const found = await one("SELECT status FROM notifications WHERE id = $1 AND school_id = $2", [id, schoolId]);
      if (!found) return "not-found";
      if (found.status !== "failed") return "not-failed";
      await pool.query(
        "UPDATE notifications SET status = 'queued', attempts = 0, next_attempt_at = $3, last_error = NULL " +
          "WHERE id = $1 AND school_id = $2 AND status = 'failed'",
        [id, schoolId, iso(now)]
      );
      return "ok";
    }
 
    return {
      contactOf, prefsOf, setPref, setPhone, enqueue,
      parentsOfStudent, classRecipients, usersByAudience, list, counts, retry
    };
  }
 
  return { forSchool, outbox };
}