// Run with:  npm run seed:demo
import { config } from "../config.js";
import { createPool } from "./pool.js";
import { seedDemoUsers } from "./seedDemoUsers.js";
 
const pool = createPool(config.databaseUrl);
try {
  const created = await seedDemoUsers(pool, { schoolSlug: config.demoSchoolSlug });
  console.log(created > 0 ? "Created " + created + " demo account(s)." : "Demo accounts already exist.");
} finally {
  await pool.end();
}