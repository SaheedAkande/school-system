// Remove a school and ALL of its data. This cannot be undone.
//   npm run school:delete -- --slug riverside --confirm riverside
import { parseArgs } from "node:util";
import { config } from "../config.js";
import { createPool } from "./pool.js";
import { deleteSchool } from "./schools.js";
 
const { values } = parseArgs({
  options: { slug: { type: "string" }, confirm: { type: "string" } }
});
 
if (!values.slug || values.confirm !== values.slug) {
  console.error("To delete a school, type its code twice:  --slug riverside --confirm riverside");
  process.exit(1);
}
 
const pool = createPool(config.databaseUrl);
try {
  const removed = await deleteSchool(pool, values.slug);
  console.log(removed ? "Deleted school " + values.slug + " and all its data." : "No school with that code.");
} finally {
  await pool.end();
}