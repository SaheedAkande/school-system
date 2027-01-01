import { processOutbox } from "../notify/outbox.js";
 
// The background worker. Every few seconds it does two jobs:
//   1. turn "class starting soon" into reminder messages
//   2. send the messages that are due
// tick() does one round (tests call it directly, with a time they choose).
// start() repeats it. It never runs two rounds at once, and one failed round
// never stops the next.
export function createJobRunner({ notifier, outbox, providers, clock = () => new Date(), log = console.error }) {
  let running = false;
 
  async function tick(now = clock()) {
    const reminders = await notifier.liveClassSoon({ now });
    const sent = await processOutbox({ outbox, providers, now });
    return { reminders, sent };
  }
 
  function start(intervalMs = 30_000) {
    const timer = setInterval(async () => {
      if (running) return;
      running = true;
      try {
        await tick();
      } catch (error) {
        log("The worker had a problem:", error);
      } finally {
        running = false;
      }
    }, intervalMs);
    timer.unref(); // do not keep the program alive just for this timer
    return () => clearInterval(timer);
  }
 
  return { tick, start };
}