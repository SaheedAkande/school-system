import { createApp } from "./app.js";
import { createPool } from "./db/pool.js";
import { createStores } from "./store/index.js";
import { config } from "./config.js";
 
const pool = createPool(config.databaseUrl);
 
const app = createApp({
  stores: createStores(pool),
  clientOrigin: config.clientOrigin,
  sessionHours: config.sessionHours,
  cookieSecure: config.cookieSecure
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