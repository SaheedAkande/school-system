// Create a real school (and its first administrator) from the command line:
//   npm run school:create -- --name "Riverside School" --slug riverside \
//       --admin-name "Sam Admin" --admin-email sam@riverside.example
// A temporary password is generated and shown ONCE.
import { randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import { config } from "../config.js";
import { createPool } from "./pool.js";
import { createSchool } from "./schools.js";
 
const { values } = parseArgs({
  options: {
    name: { type: "string" },
    slug: { type: "string" },
    term: { type: "string", default: "First Term" },
    "admin-name": { type: "string" },
    "admin-email": { type: "string" },
    currency: { type: "string", default: "USD" }
  }
});
 
if (!values.name || !values.slug || !values["admin-name"] || !values["admin-email"]) {
  console.error("Usage: npm run school:create -- --name \"School Name\" --slug code --admin-name \"Name\" --admin-email email");
  process.exit(1);
}
 
const temporaryPassword = randomBytes(12).toString("base64url");
const pool = createPool(config.databaseUrl);
try {
  await createSchool(pool, {
    name: values.name,
    slug: values.slug,
    termName: values.term,
    adminName: values["admin-name"],
    adminEmail: values["admin-email"],
    adminPassword: temporaryPassword,
    currency: values.currency
  });
  console.log("Created school:", values.name, "(school code: " + values.slug + ")");
  console.log("Administrator:", values["admin-email"]);
  console.log("Temporary password (shown only once):", temporaryPassword);
  console.log("They must change it the first time they sign in.");
} catch (error) {
  console.error("Could not create the school:", error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}