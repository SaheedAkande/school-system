import { createApp } from "./app.js";
import { createPool } from "./db/pool.js";
import { createStudentStore } from "./store/studentStore.js";
import { createUserStore } from "./store/userStore.js";
import { createSessionStore } from "./store/sessionStore.js";
import { config } from "./config.js";
 
const pool = createPool(config.databaseUrl);
const store = createStudentStore({ pool, schoolSlug: config.schoolSlug });
const userStore = createUserStore({ pool, schoolSlug: config.schoolSlug });
const sessionStore = createSessionStore({ pool });
 
// Fail fast: if the database or the school is missing, do not start
await store.init();
await userStore.init();
 
const app = createApp({
  store,
  userStore,
  sessionStore,
  clientOrigin: config.clientOrigin,
  sessionHours: config.sessionHours,
  cookieSecure: config.cookieSecure
});
 
const server = app.listen(config.port, () => {
  console.log("School API running at http://localhost:" + config.port);
});
 
// When you press Ctrl+C, close the database connections politely
process.on("SIGINT", async () => {
  server.close();
  await pool.end();
  process.exit(0);
});