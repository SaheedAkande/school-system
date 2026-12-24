// Run with:  npm run migrate
import { config } from "../config.js";
import { createPool } from "./pool.js";
import { migrate } from "./migrate.js";
 
const pool = createPool(config.databaseUrl);
try {
  const applied = await migrate(pool, config.migrationsDir);
  console.log(applied.length > 0 ? "Applied: " + applied.join(", ") : "Database is up to date.");
} finally {
  await pool.end();
}