// Run with:  npm run seed
import { config } from "../config.js";
import { createPool } from "./pool.js";
import { seedDatabase } from "./seed.js";
 
const pool = createPool(config.databaseUrl);
try {
  const seeded = await seedDatabase(pool, {
    seedPath: config.seedPath,
    schoolSlug: config.demoSchoolSlug
  });
  console.log(seeded ? "Seeded the database." : "Already seeded. Nothing to do.");
} finally {
  await pool.end();
}