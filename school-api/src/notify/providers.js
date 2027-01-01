// A message provider is whatever really sends: an email service, an SMS service.
// Like the payment provider, it is wrapped in an object with ONE ability:
//
//     send({ id, to, subject, body })  ->  { providerMessageId }
//
// and it tells us what went wrong by THROWING one of these two errors:
 
// "Try again later": the service was busy, or the network dropped.
export class TemporaryError extends Error {
  constructor(message) {
    super(message);
    this.permanent = false;
  }
}
 
// "Never worth retrying": the address does not exist, the account is blocked.
export class PermanentError extends Error {
  constructor(message) {
    super(message);
    this.permanent = true;
  }
}
 
// For development: prints what WOULD be sent. Nothing leaves your computer.
export function createConsoleProvider(channel, log = console.log) {
  return {
    channel,
    async send({ id, to, subject, body }) {
      log("[" + channel + "] to " + to + (subject ? " | " + subject : "") + "\n" + body);
      return { providerMessageId: "console-" + id };
    }
  };
}
 
// For tests: remembers everything, and can be told to fail on purpose.
export function createMemoryProvider(channel) {
  const provider = {
    channel,
    sent: [],
    attempts: 0,
    plannedFailures: [],
    // The next `count` sends fail. { permanent: true } makes them permanent failures.
    failNext(count, { permanent = false } = {}) {
      for (let i = 0; i < count; i++) provider.plannedFailures.push(permanent);
    },
    async send(message) {
      provider.attempts += 1;
      if (provider.plannedFailures.length > 0) {
        const permanent = provider.plannedFailures.shift();
        throw permanent ? new PermanentError("The address was rejected") : new TemporaryError("The service is busy");
      }
      provider.sent.push(message);
      return { providerMessageId: "memory-" + message.id };
    },
    reset() {
      provider.sent.length = 0;
      provider.attempts = 0;
      provider.plannedFailures.length = 0;
    }
  };
  return provider;
}