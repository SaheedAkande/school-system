import express from "express";
import { resolveTerm, termFrom } from "../auth/access.js";
import { isValidAmount } from "../lib/money.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../utils/httpError.js";
 
// The school office's money tools. Administrators only.
export function feesRouter({ notifier, clock }) {
  const router = express.Router();
  router.use(requireAuth, requireRole("admin"));
 
  router.get("/items", async (req, res) => {
    const term = await termFrom(req);
    res.json({
      term: { id: term.id, name: term.name },
      currency: req.user.school.currency,
      items: await req.db.ledger.listFeeItems(term.id)
    });
  });
 
  router.post("/items", async (req, res) => {
    const { name, amountMinor, classId, termId } = req.body ?? {};
    if (typeof name !== "string" || name.trim() === "" || name.length > 80) {
      throw new HttpError(400, "Enter a fee name (up to 80 characters)");
    }
    // The amount is a whole number of the smallest unit: 150000 means 1,500.00
    if (!isValidAmount(amountMinor)) {
      throw new HttpError(400, "The amount must be a whole number of the smallest unit, greater than zero");
    }
    const term = await resolveTerm(req, termId);
 
    let cls = null;
    if (classId !== undefined && classId !== null && classId !== "") {
      cls = typeof classId === "string" ? await req.db.academics.getClass(classId) : null;
      if (!cls) throw new HttpError(400, "That class does not exist");
    }
 
    const existing = await req.db.ledger.listFeeItems(term.id);
    if (existing.some((item) => item.name.toLowerCase() === name.trim().toLowerCase())) {
      throw new HttpError(409, "There is already a fee with that name in this term");
    }
    const item = await req.db.ledger.createFeeItem({
      termId: term.id,
      classId: cls ? cls.id : null,
      name: name.trim(),
      amountMinor
    });
    res.status(201).json({ item });
  });
 
  router.delete("/items/:id", async (req, res) => {
    const outcome = await req.db.ledger.deleteFeeItem(req.params.id);
    if (outcome === "not-found") throw new HttpError(404, "Fee not found");
    if (outcome === "in-use") {
      throw new HttpError(409, "Pupils have already been charged this fee. Reverse the charges instead.");
    }
    res.status(204).end();
  });
 
  // Turn the term's fee items into charges on each pupil's account
  router.post("/bill", async (req, res) => {
    const term = await resolveTerm(req, req.body?.termId);
    const result = await req.db.ledger.billTerm(term.id, req.user.id);
    res.json({ term: { id: term.id, name: term.name }, ...result });
  });
 
  // Who owes what
  router.get("/balances", async (req, res) => {
    const term = await termFrom(req);
    const students = await req.db.ledger.balances(term.id);
    const totalOwedMinor = students.reduce((sum, s) => sum + (s.balanceMinor > 0 ? s.balanceMinor : 0), 0);
    res.json({ currency: req.user.school.currency, students, totalOwedMinor });
  });

    // Queue fee reminders for parents of pupils who owe money.
  router.post("/reminders", async (req, res) => {
    const term = await resolveTerm(req, req.body?.termId);
    res.json(await notifier.feeReminders({
      user: req.user,
      termId: term.id,
      now: clock()
    }));
  });
 
  // Undo an entry by adding its opposite. The original stays on the record.
  router.post("/entries/:id/reverse", async (req, res) => {
    const reason = req.body?.reason;
    if (typeof reason !== "string" || reason.trim() === "" || reason.length > 200) {
      throw new HttpError(400, "Give a reason (up to 200 characters)");
    }
    const outcome = await req.db.ledger.reverseEntry(req.params.id, reason.trim(), req.user.id);
    if (outcome.status === "not-found") throw new HttpError(404, "Entry not found");
    if (outcome.status === "is-reversal") throw new HttpError(400, "A reversal cannot be reversed");
    if (outcome.status === "already-reversed") throw new HttpError(409, "This entry has already been reversed");
    res.status(201).json(await req.db.ledger.statement(outcome.studentId));
  });
 
  return router;
}