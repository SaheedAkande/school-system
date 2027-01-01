
import express from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../utils/httpError.js";
import { receiptPdf } from "../pdf/documents.js";
import { sendPdf } from "../utils/pdfResponse.js";

export function paymentsRouter({ paymentService }) {
  const router = express.Router();

  // ---------- the provider calls THIS, with no cookie and no login ----------
  // It is open to the world, so the signature is the only thing protecting it.
  router.post("/webhook", async (req, res) => {
    if (!req.rawBody) {
      throw new HttpError(400, "Send the event as JSON");
    }
    res.json(await paymentService.handleWebhook(req.rawBody, req.headers));
  });

  // ---------- everything below is for signed-in people ----------
  router.use(requireAuth, requireRole("admin", "parent"));

  // A payment this person may see, or "not found"
  async function visiblePayment(req) {
    const payment = await req.db.payments.get(req.params.id);
    const allowed =
      payment &&
      (req.user.role === "admin" ||
        req.user.childIds.includes(payment.studentId));

    if (!allowed) {
      throw new HttpError(404, "Payment not found");
    }

    return payment;
  }

  // The page after checkout asks this until the payment is confirmed
  router.get("/:id", async (req, res) => {
    const payment = await visiblePayment(req);

    res.json({
      payment: {
        id: payment.id,
        status: payment.status,
        amountMinor: payment.amountMinor,
        receiptNo: payment.receiptNo
      }
    });
  });

  // Receipt of a successful payment for this person to see,
  // otherwise not found.
  async function loadReceipt(req) {
    const payment = await visiblePayment(req);

    if (payment.status !== "succeeded") {
      throw new HttpError(404, "Payment not found");
    }

    const student = await req.db.students.get(payment.studentId);

    return {
      receiptNo: payment.receiptNo,
      school: req.user.school.name,
      currency: req.user.school.currency,
      student: student.name,
      amountMinor: payment.amountMinor,
      method: payment.method,
      reference: payment.reference,
      note: payment.note,
      date: payment.confirmedAt
    };
  }

  router.get("/:id/receipt", async (req, res) => {
    res.json({ receipt: await loadReceipt(req) });
  });

  router.get("/:id/receipt.pdf", async (req, res) => {
    const receipt = await loadReceipt(req);

    sendPdf(
      res,
      await receiptPdf(receipt),
      "receipt-" + receipt.receiptNo + ".pdf"
    );
  });

  return router;
}

// Only used in development: it plays the part of the payment provider's own
// checkout page, so you can pay (or fail to pay) without a real account.
export function sandboxRouter({ provider, paymentService, paymentStore }) {
  const router = express.Router();

  router.post("/complete", async (req, res) => {
    const { reference, outcome } = req.body ?? {};

    if (
      typeof reference !== "string" ||
      !["succeeded", "failed"].includes(outcome)
    ) {
      throw new HttpError(
        400,
        "Send a reference and an outcome (succeeded or failed)"
      );
    }

    const found = await paymentStore.findByReferenceUnscoped(reference);

    if (!found) {
      throw new HttpError(404, "Unknown payment");
    }

    // Build a message exactly as a provider would, sign it, and deliver it
    // through the same door a real provider would use.
    const { rawBody, headers } = provider.buildSignedEvent({
      eventId: "evt_" + reference + "_" + outcome + "_" + Date.now(),
      outcome,
      reference,
      amountMinor: found.payment.amountMinor
    });

    res.json({
      ...(await paymentService.handleWebhook(rawBody, headers)),
      paymentId: found.payment.id
    });
  });

  return router;
}
