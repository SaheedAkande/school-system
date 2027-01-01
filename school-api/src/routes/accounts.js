import express from "express";
import { randomBytes } from "node:crypto";
import { isValidAmount, isValidSignedAmount } from "../lib/money.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../utils/httpError.js";
 
// A pupil's fee account. Administrators see any. A parent sees their own children's.
// (Teachers and students are refused: fees are a family matter.)
export function accountsRouter({ paymentService, afterPayment }) {
  const router = express.Router();
  router.use(requireAuth, requireRole("admin", "parent"));
 
  // May this person see this pupil's account? Anyone else: it looks like "not found".
  async function accountStudent(req) {
    const id = req.params.studentId;
    const allowed = req.user.role === "admin" || req.user.childIds.includes(id);
    const student = allowed ? await req.db.students.get(id) : null;
    if (!student) throw new HttpError(404, "Student not found");
    return student;
  }
 
  const idempotencyKey = (req) => {
    const key = req.headers["idempotency-key"];
    return typeof key === "string" && key.length >= 8 && key.length <= 100 ? key : null;
  };
 
  router.get("/:studentId", async (req, res) => {
    const student = await accountStudent(req);
    const { entries, balanceMinor } = await req.db.ledger.statement(student.id);
    res.json({ student, currency: req.user.school.currency, balanceMinor, entries });
  });
 
  // ---------- the office records cash or a bank transfer ----------
  router.post("/:studentId/payments", requireRole("admin"), async (req, res) => {
    const student = await accountStudent(req);
    const { amountMinor, method, note } = req.body ?? {};
    if (!isValidAmount(amountMinor)) {
      throw new HttpError(400, "The amount must be a whole number of the smallest unit, greater than zero");
    }
    if (!["cash", "bank_transfer"].includes(method)) {
      throw new HttpError(400, "Method must be cash or bank_transfer");
    }
    if (note !== undefined && (typeof note !== "string" || note.length > 200)) {
      throw new HttpError(400, "The note must be text of up to 200 characters");
    }
 
    // The same request twice (a double click) returns the first result
    const key = idempotencyKey(req);
    if (key) {
      const existing = await req.db.payments.getByIdempotencyKey(key);
      if (existing) return res.status(200).json({ payment: existing, duplicate: true });
    }
 
    const balance = await req.db.ledger.balanceOf(student.id);
    if (amountMinor > balance) {
      throw new HttpError(400, "That is more than the balance owed");
    }
 
    const payment = await req.db.payments.recordOffline({
      studentId: student.id,
      amountMinor,
      method,
      note: note?.trim() || null,
      reference: "rec_" + randomBytes(12).toString("base64url"),
      createdBy: req.user.id,
      idempotencyKey: key
    });
    await afterPayment({ user: req.user, paymentId: payment.id });
    res.status(201).json({ payment, duplicate: false });
  });
  
 
  // ---------- a discount, a waiver, or an extra charge ----------
  router.post("/:studentId/adjustments", requireRole("admin"), async (req, res) => {
    const student = await accountStudent(req);
    const { amountMinor, description } = req.body ?? {};
    if (!isValidSignedAmount(amountMinor)) {
      throw new HttpError(400, "The amount must be a whole number of the smallest unit, not zero (negative reduces the balance)");
    }
    if (typeof description !== "string" || description.trim() === "" || description.length > 200) {
      throw new HttpError(400, "Say what the adjustment is for (up to 200 characters)");
    }
    await req.db.ledger.addAdjustment({
      studentId: student.id,
      amountMinor,
      description: description.trim(),
      createdBy: req.user.id
    });
    const { entries, balanceMinor } = await req.db.ledger.statement(student.id);
    res.status(201).json({ balanceMinor, entries });
  });
 
  // ---------- a parent starts an online payment ----------
  router.post("/:studentId/pay", requireRole("parent"), async (req, res) => {
    const student = await accountStudent(req);
    const { amountMinor } = req.body ?? {};
    if (!isValidAmount(amountMinor)) {
      throw new HttpError(400, "The amount must be a whole number of the smallest unit, greater than zero");
    }
    const balance = await req.db.ledger.balanceOf(student.id);
    if (amountMinor > balance) {
      throw new HttpError(400, "That is more than the balance owed");
    }
 
    const { payment, checkoutUrl, duplicate } = await paymentService.initiate(req.db, {
      studentId: student.id,
      amountMinor,
      createdBy: req.user.id,
      idempotencyKey: idempotencyKey(req),
      currency: req.user.school.currency
    });
    res.status(duplicate ? 200 : 201).json({ payment, checkoutUrl });
  });
 
  return router;
}