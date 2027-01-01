import { randomBytes } from "node:crypto";
import { HttpError } from "../utils/httpError.js";
 
// The two payment jobs that need more than one store:
//   start an online payment, and process a message from the provider.
export function createPaymentService({ paymentStore, provider, onSucceeded = async () => {} }) {
  // Starts an online payment. The AMOUNT is decided here, on the server, and
  // stored. The provider's later message is checked against it.
  async function initiate(db, { studentId, amountMinor, createdBy, idempotencyKey, currency }) {
    if (idempotencyKey) {
      const existing = await db.payments.getByIdempotencyKey(idempotencyKey);
      if (existing) {
        const { checkoutUrl } = await provider.createCheckout({ reference: existing.reference });
        return { payment: existing, checkoutUrl, duplicate: true };
      }
    }
    const reference = "pay_" + randomBytes(18).toString("base64url");
    const payment = await db.payments.createPending({ studentId, amountMinor, reference, createdBy, idempotencyKey });
    const { checkoutUrl } = await provider.createCheckout({ reference, amountMinor, currency });
    return { payment, checkoutUrl, duplicate: false };
  }
 
  // A message arrived at the webhook address. It carries no cookie and no
  // login, so the ONLY thing that proves it is genuine is its signature.
  async function handleWebhook(rawBody, headers) {
    if (!provider.verifyWebhook(rawBody, headers)) {
      throw new HttpError(401, "Invalid signature");
    }
    const event = provider.parseEvent(rawBody);
    if (!event) {
      throw new HttpError(400, "Unrecognised event");
    }
 
    const found = await paymentStore.findByReferenceUnscoped(event.reference);
    if (!found) {
      // Acknowledge (so the provider stops retrying), but do nothing
      return { received: true, result: "ignored" };
    }
 
    const result = await paymentStore.forSchool(found.schoolId).applyEvent({
  provider: provider.name,
  eventId: event.eventId,
  paymentId: found.payment.id,
  outcome: event.outcome,
  amountMinor: event.amountMinor
});

if (result === "succeeded") {
  await onSucceeded({ schoolId: found.schoolId, paymentId: found.payment.id });
}

return { received: true, result };
  }
 
  return { initiate, handleWebhook };
}