import { createHmac, timingSafeEqual } from "node:crypto";
 
// A "payment provider" is the company that takes the money (card, bank, mobile
// money). Every provider is wrapped in an object with the SAME four abilities,
// so the rest of the system never needs to know which one is in use:
//
//   createCheckout(...)       where to send the parent to pay
//   verifyWebhook(raw, headers)  did this message really come from the provider?
//   parseEvent(raw)           what does the message say?
//
// The SANDBOX provider below pretends to be a provider, so the whole payment
// flow can be built and tested without a real account or any real money.
export function createSandboxProvider({ secret }) {
  const sign = (rawBody) => createHmac("sha256", secret).update(rawBody).digest("hex");
 
  return {
    name: "sandbox",
 
    // Our own "pretend checkout" page in the React app
    createCheckout({ reference }) {
      return { checkoutUrl: "/pay/sandbox/" + reference };
    },
 
    // The provider signs every message with a secret only it and we know.
    // We recompute the signature from the RAW bytes and compare in constant time.
    verifyWebhook(rawBody, headers) {
      const given = headers["x-sandbox-signature"];
      if (typeof given !== "string" || !rawBody) return false;
      const expected = Buffer.from(sign(rawBody), "utf-8");
      const actual = Buffer.from(given, "utf-8");
      return actual.length === expected.length && timingSafeEqual(actual, expected);
    },
 
    parseEvent(rawBody) {
      let event;
      try {
        event = JSON.parse(rawBody.toString("utf-8"));
      } catch {
        return null;
      }
      const reference = event?.data?.reference;
      const outcome = event?.type === "payment.succeeded" ? "succeeded" : event?.type === "payment.failed" ? "failed" : null;
      if (typeof event?.id !== "string" || typeof reference !== "string" || !outcome) return null;
      return {
        eventId: event.id,
        outcome,
        reference,
        amountMinor: Number.isSafeInteger(event.data.amount) ? event.data.amount : null
      };
    },
 
    // Only the sandbox can do this: make a signed message, as the provider would
    buildSignedEvent({ eventId, outcome, reference, amountMinor }) {
      const body = JSON.stringify({
        id: eventId,
        type: outcome === "succeeded" ? "payment.succeeded" : "payment.failed",
        data: { reference, amount: amountMinor }
      });
      return { rawBody: Buffer.from(body), headers: { "x-sandbox-signature": sign(body) } };
    }
  };
}