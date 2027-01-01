import { createApp } from "./app.js";
import { createPool } from "./db/pool.js";
import { createStores } from "./store/index.js";
import { createSandboxProvider } from "./payments/provider.js";
import { createJobRunner } from "./jobs/runner.js";
import { createNotifier } from "./notify/notifier.js";
import { createConsoleProvider } from "./notify/providers.js";
import { config } from "./config.js";
 
// The sandbox pretends to take money. It must NEVER run on a real server.
if (config.paymentProvider === "sandbox" && process.env.NODE_ENV === "production") {
  throw new Error("PAYMENT_PROVIDER=sandbox is not allowed in production. Plug in a real payment provider.");
}
if (config.paymentProvider !== "sandbox") {
  throw new Error("No adapter for payment provider \"" + config.paymentProvider + "\" yet. See Handout 9, Section 7.");
}
 
// The console "provider" only PRINTS messages. It must never run on a real server,
// or nobody would ever receive anything.
if (config.messageProvider === "console" && process.env.NODE_ENV === "production") {
  throw new Error("MESSAGE_PROVIDER=console is not allowed in production. Plug in real email and SMS providers.");
}
if (config.messageProvider !== "console") {
  throw new Error("No adapter for message provider \"" + config.messageProvider + "\" yet. See Handout 10, Section 8.");
}
 
const pool = createPool(config.databaseUrl);
const stores = createStores(pool);
 
const app = createApp({
  stores,
  notifySecret: config.notifySecret,
  publicUrl: config.publicUrl,
  clientOrigin: config.clientOrigin,
  sessionHours: config.sessionHours,
  cookieSecure: config.cookieSecure,
  paymentProvider: createSandboxProvider({ secret: config.paymentWebhookSecret })
});
 
// Fail fast: make sure the database is reachable before accepting requests
await pool.query("SELECT 1");
 
// The background worker: reminders, and sending the messages in the outbox
const notifier = createNotifier({ stores, secret: config.notifySecret, publicUrl: config.publicUrl });
const runner = createJobRunner({
  notifier,
  outbox: stores.notificationStore.outbox,
  providers: { email: createConsoleProvider("email"), sms: createConsoleProvider("sms") }
});
const stopWorker = config.workerEnabled ? runner.start(config.workerIntervalSeconds * 1000) : () => {};
 
const server = app.listen(config.port, () => {
  console.log("School API running at http://localhost:" + config.port);
});
 
// When you press Ctrl+C, close the database connections politely
process.on("SIGINT", async () => {
  stopWorker();
  server.close();
  await pool.end();
  process.exit(0);
});