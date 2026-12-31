// Run with:  npm run seed:fees
import { config } from "../config.js";
import { createPool } from "./pool.js";
import { seedFees } from "./seedFees.js";
 
const pool = createPool(config.databaseUrl);
try {
  const a = await seedFees(pool, { schoolSlug: config.demoSchoolSlug });
  const b = await seedFees(pool, { schoolSlug: "hilltop" });
  console.log(a || b ? "Created sample fees, bills and a payment." : "Sample fees already exist (or the schools are missing).");
} finally {
  await pool.end();
}