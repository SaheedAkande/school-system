import { createApp } from "./app.js";
import { createPool } from "./db/pool.js";
import { createStores } from "./store/index.js";
import { createSandboxProvider } from "./payments/provider.js";
import { config } from "./config.js";
 
// The sandbox pretends to take money. It must NEVER run on a real server.
if (config.paymentProvider === "sandbox" && process.env.NODE_ENV === "production") {
  throw new Error("PAYMENT_PROVIDER=sandbox is not allowed in production. Plug in a real payment provider.");
}
if (config.paymentProvider !== "sandbox") {
  throw new Error("No adapter for payment provider \"" + config.paymentProvider + "\" yet. See Handout 9, Section 7.");
}
 
const pool = createPool(config.databaseUrl);
 
const app = createApp({
  stores: createStores(pool),
  clientOrigin: config.clientOrigin,
  sessionHours: config.sessionHours,
  cookieSecure: config.cookieSecure,
  paymentProvider: createSandboxProvider({ secret: config.paymentWebhookSecret })
});
 
// Fail fast: make sure the database is reachable before accepting requests
await pool.query("SELECT 1");
 
const server = app.listen(config.port, () => {
  console.log("School API running at http://localhost:" + config.port);
});
 
// When you press Ctrl+C, close the database connections politely
process.on("SIGINT", async () => {
  server.close();
  await pool.end();
  process.exit(0);
});