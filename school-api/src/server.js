import { createApp } from "./app.js";
import { createPool } from "./db/pool.js";
import { createSchoolStore } from "./store/schoolStore.js";
import { createSessionStore } from "./store/sessionStore.js";
import { createStudentStore } from "./store/studentStore.js";
import { createUserStore } from "./store/userStore.js";
import { config } from "./config.js";
 
const pool = createPool(config.databaseUrl);
 
const app = createApp({
  schoolStore: createSchoolStore({ pool }),
  studentStore: createStudentStore({ pool }),
  userStore: createUserStore({ pool }),
  sessionStore: createSessionStore({ pool }),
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