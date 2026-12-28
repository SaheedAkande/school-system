import { createHash, randomBytes } from "node:crypto";
 
// 32 random bytes = 256 bits: impossible to guess
export function newSessionToken() {
  return randomBytes(32).toString("base64url");
}
 
// What we store in the database. A fast hash is fine here, because the
// token is already random. (Passwords are different: they need a slow hash.)
export function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}