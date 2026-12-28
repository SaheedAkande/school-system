// Helpers for tests that need a real database.
// IMPORTANT: these WIPE the database they connect to, so they only ever
// touch the TEST database, and they refuse to run on anything else.
import { config } from "../src/config.js";
import { createPool } from "../src/db/pool.js";
import { migrate } from "../src/db/migrate.js";
import { seedDatabase } from "../src/db/seed.js";
import { seedDemoUsers } from "../src/db/seedDemoUsers.js";
 
// Password hashing is deliberately slow. In tests we make it fast.
process.env.SCRYPT_N = process.env.SCRYPT_N || "4096";
 
export async function createTestPool() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error("TEST_DATABASE_URL is not set in .env");
  }
  if (url === process.env.DATABASE_URL) {
    throw new Error("TEST_DATABASE_URL must be a different database from DATABASE_URL");
  }
  if (!new URL(url).pathname.endsWith("_test")) {
    throw new Error("The test database name must end with _test");
  }
  const pool = createPool(url);
  await migrate(pool, config.migrationsDir);
  return pool;
}
 
// Empties every table, then loads the seed and the demo accounts again
export async function resetAndSeed(pool) {
  const tables = [
    "sessions", "scores", "parent_students", "students", "users",
    "subjects", "classes", "terms", "schools"
  ];
  for (const table of tables) {
    await pool.query("DELETE FROM " + table);
  }
  await seedDatabase(pool, { seedPath: config.seedPath, schoolSlug: config.schoolSlug });
  await seedDemoUsers(pool, { schoolSlug: config.schoolSlug });
}