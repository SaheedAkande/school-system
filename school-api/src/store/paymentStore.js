// Payments: money coming in. Every payment that succeeds becomes exactly one
// ledger entry, in the SAME transaction, so the payment record and the ledger
// can never disagree.
export function createPaymentStore({ pool }) {
  const num = (value) => Number(value);
 
  const toPayment = (r) => ({
    id: r.id,
    studentId: r.student_id,
    amountMinor: num(r.amount_minor),
    method: r.method,
    status: r.status,
    reference: r.reference,
    receiptNo: r.receipt_no === null || r.receipt_no === undefined ? null : num(r.receipt_no),
    note: r.note ?? null,
    createdAt: r.created_at,
    confirmedAt: r.confirmed_at ?? null
  });
 
  const COLUMNS =
    "id, student_id, amount_minor, method, status, reference, receipt_no, note, created_at, confirmed_at";
 
  // The next receipt number for a school: 1, 2, 3... never repeated, never skipped
  async function nextReceiptNumber(client, schoolId) {
    await client.query(
      "INSERT INTO counters (school_id, name, value) VALUES ($1, 'receipt', 0) ON CONFLICT DO NOTHING",
      [schoolId]
    );
    const result = await client.query(
      "UPDATE counters SET value = value + 1 WHERE school_id = $1 AND name = 'receipt' RETURNING value",
      [schoolId]
    );
    return num(result.rows[0].value);
  }
 
  // A deliberate exception to "always know the school": the payment provider
  // calls us with only a reference. References are long random strings that
  // nobody can guess, and the school is read FROM the payment found.
  async function findByReferenceUnscoped(reference) {
    const result = await pool.query(
      "SELECT school_id, " + COLUMNS + " FROM payments WHERE reference = $1",
      [reference]
    );
    const row = result.rows[0];
    return row ? { schoolId: row.school_id, payment: toPayment(row) } : null;
  }
 
  function forSchool(schoolId) {
    if (typeof schoolId !== "string" || schoolId === "") {
      throw new Error("A school id is required");
    }
 
    async function inTransaction(work) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await work(client);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    }
 
    async function get(id) {
      const result = await pool.query(
        "SELECT " + COLUMNS + " FROM payments WHERE id = $1 AND school_id = $2",
        [id, schoolId]
      );
      return result.rows[0] ? toPayment(result.rows[0]) : null;
    }
 
    async function getByIdempotencyKey(key) {
      const result = await pool.query(
        "SELECT " + COLUMNS + " FROM payments WHERE school_id = $1 AND idempotency_key = $2",
        [schoolId, key]
      );
      return result.rows[0] ? toPayment(result.rows[0]) : null;
    }
 
    // An online payment that has been started but not yet confirmed
    async function createPending({ studentId, amountMinor, reference, createdBy, idempotencyKey }) {
      const created = await pool.query(
        "INSERT INTO payments (school_id, student_id, amount_minor, method, status, reference, idempotency_key, created_by) " +
          "VALUES ($1, $2, $3, 'online', 'pending', $4, $5, $6) RETURNING id",
        [schoolId, studentId, amountMinor, reference, idempotencyKey ?? null, createdBy]
      );
      return get(created.rows[0].id);
    }
 
    // Cash or bank transfer taken at the office: succeeds at once.
    // The payment AND its ledger entry are saved together, or not at all.
    async function recordOffline({ studentId, amountMinor, method, note, reference, createdBy, idempotencyKey }) {
      return inTransaction(async (client) => {
        const receiptNo = await nextReceiptNumber(client, schoolId);
        const created = await client.query(
          "INSERT INTO payments (school_id, student_id, amount_minor, method, status, reference, receipt_no, note, " +
            "idempotency_key, created_by, confirmed_at) " +
            "VALUES ($1, $2, $3, $4, 'succeeded', $5, $6, $7, $8, $9, now()) RETURNING id",
          [schoolId, studentId, amountMinor, method, reference, receiptNo, note ?? null, idempotencyKey ?? null, createdBy]
        );
        const paymentId = created.rows[0].id;
        await client.query(
          "INSERT INTO ledger_entries (school_id, student_id, kind, amount_minor, description, payment_id, created_by) " +
            "VALUES ($1, $2, 'payment', $3, $4, $5, $6)",
          [schoolId, studentId, -amountMinor, "Payment received (receipt " + receiptNo + ")", paymentId, createdBy]
        );
        return paymentId;
      }).then(get);
    }
 
    // The provider told us what happened to an online payment.
    // Returns: "duplicate", "ignored", "already-processed", "failed",
    // "amount-mismatch" or "succeeded".
    async function applyEvent({ provider, eventId, paymentId, outcome, amountMinor }) {
      return inTransaction(async (client) => {
        // Have we seen this exact message before? Then do nothing.
        const seen = await client.query(
          "INSERT INTO payment_events (provider, event_id, school_id, payment_id, outcome) " +
            "VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING RETURNING id",
          [provider, eventId, schoolId, paymentId, outcome]
        );
        if (seen.rows.length === 0) return "duplicate";
 
        const found = await client.query(
          "SELECT id, student_id, amount_minor, status FROM payments WHERE id = $1 AND school_id = $2",
          [paymentId, schoolId]
        );
        const payment = found.rows[0];
        if (!payment) return "ignored";
        if (payment.status !== "pending") return "already-processed";
 
        if (outcome !== "succeeded") {
          await client.query(
            "UPDATE payments SET status = 'failed' WHERE id = $1 AND school_id = $2 AND status = 'pending'",
            [paymentId, schoolId]
          );
          return "failed";
        }
 
        // Never credit more (or less) than we asked for
        if (amountMinor !== num(payment.amount_minor)) {
          await client.query(
            "UPDATE payments SET status = 'failed', note = 'The amount paid did not match the amount asked for' " +
              "WHERE id = $1 AND school_id = $2 AND status = 'pending'",
            [paymentId, schoolId]
          );
          return "amount-mismatch";
        }
 
        const receiptNo = await nextReceiptNumber(client, schoolId);
        // Only the FIRST confirmation can change a pending payment
        const updated = await client.query(
          "UPDATE payments SET status = 'succeeded', confirmed_at = now(), receipt_no = $3 " +
            "WHERE id = $1 AND school_id = $2 AND status = 'pending'",
          [paymentId, schoolId, receiptNo]
        );
        if (updated.rowCount === 0) return "already-processed";
 
        await client.query(
          "INSERT INTO ledger_entries (school_id, student_id, kind, amount_minor, description, payment_id) " +
            "VALUES ($1, $2, 'payment', $3, $4, $5)",
          [schoolId, payment.student_id, -amountMinor, "Online payment (receipt " + receiptNo + ")", paymentId]
        );
        return "succeeded";
      });
    }
 
    return { get, getByIdempotencyKey, createPending, recordOffline, applyEvent };
  }
 
  return { forSchool, findByReferenceUnscoped };
}