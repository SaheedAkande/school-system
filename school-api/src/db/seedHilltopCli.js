// Run with:  npm run seed:hilltop
import { config } from "../config.js";
import { createPool } from "./pool.js";
import { seedHilltop } from "./seedHilltop.js";
 
const pool = createPool(config.databaseUrl);
try {
  const created = await seedHilltop(pool);
  console.log(created ? "Created Hilltop Academy (school code: hilltop)." : "Hilltop Academy already exists.");
} finally {
  await pool.end();
}