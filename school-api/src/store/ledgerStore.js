// The fees ledger. IMPORTANT: this file only ever INSERTS into ledger_entries.
// It never updates or deletes a ledger row. A mistake is fixed by adding a
// reversal entry. (A test checks this rule by reading this very file.)
export function createLedgerStore({ pool }) {
  function forSchool(schoolId) {
    if (typeof schoolId !== "string" || schoolId === "") {
      throw new Error("A school id is required");
    }
 
    const one = async (sql, params) => (await pool.query(sql, params)).rows[0] ?? null;
    // Amounts are BIGINT. The driver may give them as text, so always convert.
    const num = (value) => Number(value);
 
    // ---------- the fee items a school charges ----------
    const toItem = (r) => ({
      id: r.id,
      name: r.name,
      amountMinor: num(r.amount_minor),
      classId: r.class_id ?? null,
      className: r.class_name ?? null
    });
 
    async function listFeeItems(termId) {
      const result = await pool.query(
        "SELECT fi.id, fi.name, fi.amount_minor, fi.class_id, c.name AS class_name " +
          "FROM fee_items fi LEFT JOIN classes c ON c.id = fi.class_id AND c.school_id = fi.school_id " +
          "WHERE fi.school_id = $1 AND fi.term_id = $2 ORDER BY fi.name",
        [schoolId, termId]
      );
      return result.rows.map(toItem);
    }
 
    async function createFeeItem({ termId, classId, name, amountMinor }) {
      const created = await pool.query(
        "INSERT INTO fee_items (school_id, term_id, class_id, name, amount_minor) VALUES ($1, $2, $3, $4, $5) RETURNING id",
        [schoolId, termId, classId ?? null, name, amountMinor]
      );
      const row = await one(
        "SELECT fi.id, fi.name, fi.amount_minor, fi.class_id, c.name AS class_name " +
          "FROM fee_items fi LEFT JOIN classes c ON c.id = fi.class_id AND c.school_id = fi.school_id " +
          "WHERE fi.id = $1 AND fi.school_id = $2",
        [created.rows[0].id, schoolId]
      );
      return toItem(row);
    }
 
    // Returns "deleted", "not-found" or "in-use" (pupils have already been charged)
    async function deleteFeeItem(id) {
      const used = await one(
        "SELECT COUNT(*) AS n FROM ledger_entries WHERE fee_item_id = $1 AND school_id = $2",
        [id, schoolId]
      );
      if (num(used.n) > 0) return "in-use";
      const result = await pool.query("DELETE FROM fee_items WHERE id = $1 AND school_id = $2", [id, schoolId]);
      return result.rowCount > 0 ? "deleted" : "not-found";
    }
 
    // ---------- billing ----------
    // Charges every enrolled pupil for every fee item of the term that applies
    // to them (all classes, or just their own). Safe to run again: a pupil is
    // charged each item ONCE (the database's unique index), so a second run
    // only bills pupils who were added since.
    async function billTerm(termId, createdBy) {
      const eligible = await one(
        "SELECT COUNT(*) AS n FROM fee_items fi JOIN enrollments e " +
          "ON e.school_id = fi.school_id AND e.term_id = fi.term_id " +
          "AND (fi.class_id IS NULL OR fi.class_id = e.class_id) " +
          "WHERE fi.school_id = $1 AND fi.term_id = $2",
        [schoolId, termId]
      );
      const result = await pool.query(
        "INSERT INTO ledger_entries (school_id, student_id, term_id, kind, amount_minor, description, fee_item_id, created_by) " +
          "SELECT $1, e.student_id, e.term_id, 'charge', fi.amount_minor, fi.name, fi.id, $3 " +
          "FROM fee_items fi JOIN enrollments e " +
          "ON e.school_id = fi.school_id AND e.term_id = fi.term_id " +
          "AND (fi.class_id IS NULL OR fi.class_id = e.class_id) " +
          "WHERE fi.school_id = $1 AND fi.term_id = $2 ON CONFLICT DO NOTHING",
        [schoolId, termId, createdBy]
      );
      const total = num(eligible.n);
      return { eligible: total, created: result.rowCount, skipped: total - result.rowCount };
    }
 
    // ---------- statements ----------
    async function balanceOf(studentId) {
      const row = await one(
        "SELECT COALESCE(SUM(amount_minor), 0) AS balance FROM ledger_entries WHERE school_id = $1 AND student_id = $2",
        [schoolId, studentId]
      );
      return num(row.balance);
    }
 
    // Every entry in order, with the running balance after each one
    async function statement(studentId) {
      const result = await pool.query(
        "SELECT le.id, le.kind, le.amount_minor, le.description, le.created_at, le.term_id, le.fee_item_id, " +
          "le.payment_id, le.reverses_id, " +
          "(SELECT COUNT(*) FROM ledger_entries r WHERE r.reverses_id = le.id AND r.school_id = le.school_id) AS reversed " +
          "FROM ledger_entries le WHERE le.school_id = $1 AND le.student_id = $2 ORDER BY le.created_at, le.id",
        [schoolId, studentId]
      );
      let running = 0;
      const entries = result.rows.map((r) => {
        running += num(r.amount_minor);
        return {
          id: r.id,
          kind: r.kind,
          amountMinor: num(r.amount_minor),
          description: r.description,
          createdAt: r.created_at,
          paymentId: r.payment_id ?? null,
          reversesId: r.reverses_id ?? null,
          reversed: num(r.reversed) > 0,
          balanceAfterMinor: running
        };
      });
      return { entries, balanceMinor: running };
    }
 
    // Everyone's balance, with the class they are in for a term
    async function balances(termId) {
      const result = await pool.query(
        "SELECT st.id, st.full_name, c.name AS class_name, COALESCE(SUM(le.amount_minor), 0) AS balance " +
          "FROM students st " +
          "LEFT JOIN enrollments e ON e.student_id = st.id AND e.school_id = st.school_id AND e.term_id = $2 " +
          "LEFT JOIN classes c ON c.id = e.class_id AND c.school_id = e.school_id " +
          "LEFT JOIN ledger_entries le ON le.student_id = st.id AND le.school_id = st.school_id " +
          "WHERE st.school_id = $1 GROUP BY st.id, st.full_name, c.name ORDER BY st.full_name, st.id",
        [schoolId, termId]
      );
      return result.rows.map((r) => ({
        studentId: r.id,
        name: r.full_name,
        className: r.class_name ?? null,
        balanceMinor: num(r.balance)
      }));
    }
 
    // ---------- changes to a pupil's account ----------
    async function addAdjustment({ studentId, amountMinor, description, createdBy }) {
      const created = await pool.query(
        "INSERT INTO ledger_entries (school_id, student_id, kind, amount_minor, description, created_by) " +
          "VALUES ($1, $2, 'adjustment', $3, $4, $5) RETURNING id",
        [schoolId, studentId, amountMinor, description, createdBy]
      );
      return created.rows[0].id;
    }
 
    // Cancels an entry by adding its opposite. Returns "ok", "not-found",
    // "is-reversal" (you cannot reverse a reversal) or "already-reversed".
    async function reverseEntry(entryId, reason, createdBy) {
      const entry = await one(
        "SELECT id, student_id, term_id, kind, amount_minor FROM ledger_entries WHERE id = $1 AND school_id = $2",
        [entryId, schoolId]
      );
      if (!entry) return { status: "not-found" };
      if (entry.kind === "reversal") return { status: "is-reversal" };
      const already = await one(
        "SELECT id FROM ledger_entries WHERE reverses_id = $1 AND school_id = $2",
        [entryId, schoolId]
      );
      if (already) return { status: "already-reversed" };
 
      try {
        const created = await pool.query(
          "INSERT INTO ledger_entries (school_id, student_id, term_id, kind, amount_minor, description, reverses_id, created_by) " +
            "VALUES ($1, $2, $3, 'reversal', $4, $5, $6, $7) RETURNING id",
          [schoolId, entry.student_id, entry.term_id, -num(entry.amount_minor), "Reversal: " + reason, entryId, createdBy]
        );
        return { status: "ok", id: created.rows[0].id, studentId: entry.student_id };
      } catch (error) {
        // two people reversing at the same moment: the unique index lets only one win
        if (error.code === "23505" || /unique/i.test(error.message)) return { status: "already-reversed" };
        throw error;
      }
    }
 
    return {
      listFeeItems, createFeeItem, deleteFeeItem, billTerm,
      balanceOf, statement, balances, addAdjustment, reverseEntry
    };
  }
 
  return { forSchool };
}