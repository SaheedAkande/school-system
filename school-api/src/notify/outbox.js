import { PermanentError } from "./providers.js";
 
// How long to wait before the next try: 30 seconds, then 1 minute, 2, 4, 8...
// and never more than an hour. (The first try is attempt 1.)
export function backoffSeconds(attempts) {
  return Math.min(3600, 30 * 2 ** (Math.max(1, attempts) - 1));
}
 
// One round of the worker: take the messages that are due, send each one, and
// record what happened. `outbox` is the unscoped store; `providers` is
// { email, sms }; `now` comes from the caller so tests can control time.
export async function processOutbox({ outbox, providers, now = new Date(), batch = 20, maxAttempts = 5, lockSeconds = 300 }) {
  const claimed = await outbox.claimDue({ now, batch, lockSeconds });
  const summary = { claimed: claimed.length, sent: 0, retried: 0, failed: 0 };
 
  for (const message of claimed) {
    try {
      const provider = providers[message.channel];
      if (!provider) throw new PermanentError("No provider is set up for " + message.channel);
 
      // message.id doubles as an "idempotency key": a real provider can use it to
      // refuse to send the same message twice if we have to retry.
      const result = await provider.send({
        id: message.id,
        to: message.to,
        subject: message.subject,
        body: message.body
      });
      await outbox.markSent(message.id, result?.providerMessageId ?? null, now);
      summary.sent += 1;
    } catch (error) {
      const text = String(error?.message ?? error).slice(0, 300);
      // A permanent error, or too many tries: stop. Anything else: try again later.
      if (error?.permanent === true || message.attempts >= maxAttempts) {
        await outbox.markFailed(message.id, text);
        summary.failed += 1;
      } else {
        const next = new Date(now.getTime() + backoffSeconds(message.attempts) * 1000);
        await outbox.markRetry(message.id, text, next);
        summary.retried += 1;
      }
    }
  }
  return summary;
}