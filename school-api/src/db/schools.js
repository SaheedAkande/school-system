import { hashPassword, validatePassword } from "../auth/passwords.js";
import { DEFAULT_SUBJECTS } from "../lib/defaults.js";
import { isValidCurrency } from "../lib/money.js";
 
// 3 to 40 characters: lowercase letters, digits and hyphens,
// starting and ending with a letter or a digit
const SLUG = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const RESERVED = ["admin", "api", "www", "app", "login", "static", "assets", "help", "support", "mail", "platform", "demo"];
 
export function validateSlug(slug) {
  if (typeof slug !== "string" || !SLUG.test(slug)) {
    return "Use 3 to 40 characters: lowercase letters, digits and hyphens, starting and ending with a letter or digit.";
  }
  if (RESERVED.includes(slug)) {
    return "That school code is reserved.";
  }
  return "";
}
 
// Creates a whole new school in ONE transaction: the school, its current term,
// its subjects, and its first administrator. If anything fails, nothing is kept.
export async function createSchool(pool, {
  name,
  slug,
  termName = "First Term",
  adminName,
  adminEmail,
  adminPassword,
  adminMustChangePassword = true,
currency = "USD"
}) {
  if (typeof name !== "string" || name.trim() === "") throw new Error("A school name is required");
  const slugProblem = validateSlug(slug);
  if (slugProblem) throw new Error(slugProblem);
  if (!isValidCurrency(currency)) throw new Error("The currency must be a three-letter code such as USD");
  if (typeof adminName !== "string" || adminName.trim() === "") throw new Error("The administrator needs a name");
  if (typeof adminEmail !== "string" || !adminEmail.includes("@")) throw new Error("The administrator needs an email address");
  const passwordProblem = validatePassword(adminPassword);
  if (passwordProblem) throw new Error(passwordProblem);
 
  const passwordHash = await hashPassword(adminPassword); // the slow part, done before the transaction
 
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
 
    const existing = await client.query("SELECT id FROM schools WHERE slug = $1", [slug]);
    if (existing.rows.length > 0) {
      throw new Error('A school with the code "' + slug + '" already exists');
    }
 
    const school = await client.query(
      "INSERT INTO schools (name, slug, currency) VALUES ($1, $2, $3) RETURNING id",
      [name.trim(), slug, currency]
    );
    const schoolId = school.rows[0].id;
 
    const term = await client.query(
      "INSERT INTO terms (school_id, name, is_current) VALUES ($1, $2, true) RETURNING id",
      [schoolId, termName]
    );
    const termId = term.rows[0].id;
 
    const subjectIds = [];
    for (let i = 0; i < DEFAULT_SUBJECTS.length; i++) {
  const subject = await client.query(
    "INSERT INTO subjects (school_id, name, sort_order) VALUES ($1, $2, $3) RETURNING id",
    [schoolId, DEFAULT_SUBJECTS[i], i + 1]
  );
      subjectIds.push(subject.rows[0].id);
    }
 
    const admin = await client.query(
      "INSERT INTO users (school_id, name, email, role, password_hash, must_change_password) " +
        "VALUES ($1, $2, $3, 'admin', $4, $5) RETURNING id",
      [schoolId, adminName.trim(), adminEmail.trim().toLowerCase(), passwordHash, Boolean(adminMustChangePassword)]
    );
 
    await client.query("COMMIT");
    return { schoolId, termId, subjectIds, adminId: admin.rows[0].id };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
 
// Offboarding: removes the school and EVERYTHING that belongs to it
// (students, scores, users, sessions) through the ON DELETE CASCADE rules.
export async function deleteSchool(pool, slug) {
  const result = await pool.query("DELETE FROM schools WHERE slug = $1", [slug]);
  return result.rowCount > 0;
}