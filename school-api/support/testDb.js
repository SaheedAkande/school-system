// Helpers for tests that need a real database.
// IMPORTANT: these WIPE the database they connect to, so they only ever
// touch the TEST database, and they refuse to run on anything else.
import { config } from "../src/config.js";
import { createPool } from "../src/db/pool.js";
import { migrate } from "../src/db/migrate.js";
import { seedDatabase } from "../src/db/seed.js";
import { seedDemoUsers } from "../src/db/seedDemoUsers.js";
import { seedHilltop } from "../src/db/seedHilltop.js";
import { seedFees } from "../src/db/seedFees.js";
 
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
 
// Empties every table, then loads the sample school and its demo accounts.
// Pass { hilltop: true } to ALSO create the second school.
export async function resetAndSeed(pool, { hilltop = false, fees = false } = {}) {
    const tables = [
    "live_classes", "notifications", "notification_prefs",
    "payment_events", "ledger_entries", "payments", "fee_items", "counters",
    "sessions", "announcements", "attendance", "teaching_assignments", "enrollments",
    "scores", "parent_students", "students", "users", "subjects", "classes", "terms", "schools"
  ];
  for (const table of tables) {
    await pool.query("DELETE FROM " + table);
  }
  await seedDatabase(pool, { seedPath: config.seedPath, schoolSlug: config.demoSchoolSlug });
  await seedDemoUsers(pool, { schoolSlug: config.demoSchoolSlug });
  if (hilltop) {
    await seedHilltop(pool);
  }
    if (fees) {
    await seedFees(pool, { schoolSlug: config.demoSchoolSlug });
    if (hilltop) await seedFees(pool, { schoolSlug: "hilltop" });
  }
}