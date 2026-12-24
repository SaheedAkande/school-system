// injection-demo.js - why we NEVER build SQL by joining strings together
// Run with:  node --env-file=.env scripts/injection-demo.js
import { config } from "../src/config.js";
import { createPool } from "../src/db/pool.js";
 
const pool = createPool(config.databaseUrl);
 
// DANGEROUS: the user's text becomes part of the SQL itself
async function unsafeFind(name) {
  const sql = "SELECT full_name FROM students WHERE full_name = '" + name + "'";
  console.log("  SQL sent:", sql);
  return (await pool.query(sql)).rows.length;
}
 
// SAFE: the SQL is fixed, and the text travels separately as a parameter
async function safeFind(name) {
  const sql = "SELECT full_name FROM students WHERE full_name = $1";
  console.log("  SQL sent:", sql, " with parameter:", JSON.stringify(name));
  return (await pool.query(sql, [name])).rows.length;
}
 
const attack = "x' OR '1'='1";
 
console.log("1. An honest search for Mei Lin, unsafe version:");
console.log("  rows found:", await unsafeFind("Mei Lin"));
 
console.log("2. The attack, unsafe version:");
console.log("  rows found:", await unsafeFind(attack), "(it leaked the whole table!)");
 
console.log("3. The same attack, safe version:");
console.log("  rows found:", await safeFind(attack), "(nobody has that name)");
 
await pool.end();