import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
 
const scryptAsync = promisify(scrypt);
 
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;
const DEFAULT_COST = 65536; // N = 2^16: about 64 MB of memory for every hash
const BLOCK_SIZE = 8;       // r
const PARALLELISM = 2;      // p
const MAX_MEMORY = 256 * 1024 * 1024;
 
// Tests set SCRYPT_N to a small number so they run quickly.
// Real servers never set it.
function currentCost() {
  return Number(process.env.SCRYPT_N) || DEFAULT_COST;
}
 
function derive(password, salt, N, r, p) {
  return scryptAsync(password.normalize("NFKC"), salt, KEY_LENGTH, {
    N,
    r,
    p,
    maxmem: MAX_MEMORY
  });
}
 
// Returns a text like:  scrypt$65536$8$2$<salt>$<hash>
// Everything needed to check a password later is inside the text itself,
// including the settings, so we can strengthen them in the future.
export async function hashPassword(password) {
  const N = currentCost();
  const salt = randomBytes(SALT_LENGTH);
  const key = await derive(password, salt, N, BLOCK_SIZE, PARALLELISM);
  return [
    "scrypt",
    N,
    BLOCK_SIZE,
    PARALLELISM,
    salt.toString("base64"),
    key.toString("base64")
  ].join("$");
}
 
export async function verifyPassword(password, stored) {
  const parts = String(stored ?? "").split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
 
  const [, N, r, p, saltText, keyText] = parts;
  const expected = Buffer.from(keyText, "base64");
  const actual = await derive(password, Buffer.from(saltText, "base64"), Number(N), Number(r), Number(p));
 
  // Compare in constant time, so timing reveals nothing about the hash
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
 
const MIN_LENGTH = 10;
const MAX_LENGTH = 128;
const COMMON = ["password", "password1", "1234567890", "qwertyuiop", "iloveyou12", "letmein123"];
 
// Returns "" when the password is acceptable, otherwise a message.
// Length matters far more than fancy character rules.
export function validatePassword(password) {
  if (typeof password !== "string") return "Enter a password.";
  if (password.length < MIN_LENGTH) return "Use at least " + MIN_LENGTH + " characters.";
  if (password.length > MAX_LENGTH) return "Use at most " + MAX_LENGTH + " characters.";
  if (COMMON.includes(password.toLowerCase())) return "That password is too common.";
  return "";
}