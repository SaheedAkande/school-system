import { createApp } from "./app.js";
import { createPool } from "./db/pool.js";
import { createStudentStore } from "./store/studentStore.js";
import { config } from "./config.js";
 
const pool = createPool(config.databaseUrl);
const store = createStudentStore({ pool, schoolSlug: config.schoolSlug });
 
// Fail fast: if the database or the school is missing, do not start
await store.init();
 
const app = createApp({ store, clientOrigin: config.clientOrigin });
 
const server = app.listen(config.port, () => {
  console.log("School API running at http://localhost:" + config.port);
});
 
// When you press Ctrl+C, close the database connections politely
process.on("SIGINT", async () => {
  server.close();
  await pool.end();
  process.exit(0);
});