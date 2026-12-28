import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, validatePassword, verifyPassword } from "../src/auth/passwords.js";
import { hashToken, newSessionToken } from "../src/auth/tokens.js";
import { parseCookies, sessionCookie } from "../src/auth/cookies.js";
import { createLoginLimiter } from "../src/auth/loginLimiter.js";
import "../support/testDb.js"; // makes hashing fast for tests
 
test("a hash is not the password, and shows its settings", async () => {
  const hash = await hashPassword("correct horse battery");
  assert.ok(hash.startsWith("scrypt$"));
  assert.ok(!hash.includes("correct horse battery"));
  assert.equal(hash.split("$").length, 6);
});
 
test("the same password gives a different hash every time (salt)", async () => {
  const a = await hashPassword("same-password-123");
  const b = await hashPassword("same-password-123");
  assert.notEqual(a, b);
});
 
test("the right password verifies, wrong ones do not", async () => {
  const hash = await hashPassword("correct horse battery");
  assert.equal(await verifyPassword("correct horse battery", hash), true);
  assert.equal(await verifyPassword("correct horse batterY", hash), false);
  assert.equal(await verifyPassword("", hash), false);
});
 
test("garbage in the hash column never verifies and never crashes", async () => {
  assert.equal(await verifyPassword("anything", null), false);
  assert.equal(await verifyPassword("anything", ""), false);
  assert.equal(await verifyPassword("anything", "plaintext-password"), false);
  assert.equal(await verifyPassword("anything", "scrypt$1$2$3"), false);
});
 
test("password rules: length counts, common passwords are refused", () => {
  assert.equal(validatePassword("short"), "Use at least 10 characters.");
  assert.equal(validatePassword("x".repeat(129)), "Use at most 128 characters.");
  assert.equal(validatePassword("1234567890"), "That password is too common.");
  assert.equal(validatePassword("a long passphrase is fine"), "");
  assert.equal(validatePassword(12345), "Enter a password.");
});
 
test("session tokens are long, unique and stored only as a hash", () => {
  const a = newSessionToken();
  const b = newSessionToken();
  assert.notEqual(a, b);
  assert.ok(a.length >= 40);
  assert.notEqual(hashToken(a), a);
  assert.equal(hashToken(a), hashToken(a));
  assert.equal(hashToken(a).length, 64);
});
 
test("cookies are parsed, and the session cookie is locked down", () => {
  assert.deepEqual(parseCookies("a=1; sid=abc%20d; b=2"), { a: "1", sid: "abc d", b: "2" });
  assert.deepEqual(parseCookies(undefined), {});
  const cookie = sessionCookie("tok", { maxAgeSeconds: 60, secure: true });
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /Max-Age=60/);
  assert.doesNotMatch(sessionCookie("tok", { maxAgeSeconds: 60, secure: false }), /Secure/);
});
 
test("the login limiter blocks after too many failures, per email and address", () => {
  const limiter = createLoginLimiter({ maxFailures: 3, windowMs: 60000 });
  for (let i = 0; i < 3; i++) limiter.recordFailure("A@x.test", "1.1.1.1");
  assert.ok(limiter.check("a@x.test", "1.1.1.1") > 0);   // blocked (case ignored)
  assert.equal(limiter.check("a@x.test", "2.2.2.2"), 0); // other address: fine
  assert.equal(limiter.check("b@x.test", "1.1.1.1"), 0); // other email: fine
  limiter.reset("a@x.test", "1.1.1.1");
  assert.equal(limiter.check("a@x.test", "1.1.1.1"), 0);
});