import express from "express";
import { sessionCookie, clearedCookie } from "../auth/cookies.js";
import { hashPassword, validatePassword, verifyPassword } from "../auth/passwords.js";
import { hashToken, newSessionToken } from "../auth/tokens.js";
import { requireSession } from "../middleware/auth.js";
import { HttpError } from "../utils/httpError.js";
 
// A fake hash used when the email does not exist, so that "unknown email"
// takes as long as "wrong password" and timing reveals nothing.
let dummyHash = null;
async function getDummyHash() {
  dummyHash ??= await hashPassword("this-is-not-a-real-password");
  return dummyHash;
}
 
export function authRouter({ userStore, sessionStore, limiter, config }) {
  const router = express.Router();
  const maxAgeSeconds = config.sessionHours * 3600;
 
  // A NEW token on every login (never reuse one), stored only as a hash
  async function startSession(res, userId) {
    const token = newSessionToken();
    const expiresAt = new Date(Date.now() + maxAgeSeconds * 1000);
    await sessionStore.create(userId, hashToken(token), expiresAt);
    res.setHeader("Set-Cookie", sessionCookie(token, { maxAgeSeconds, secure: config.cookieSecure }));
  }
 
  router.post("/login", async (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== "string" || typeof password !== "string" || email === "" || password === "") {
      throw new HttpError(400, "Enter your email and password");
    }
 
    const ip = req.socket.remoteAddress ?? "unknown";
    const wait = limiter.check(email, ip);
    if (wait > 0) {
      throw new HttpError(429, "Too many failed attempts. Try again later.", {
        "Retry-After": String(wait)
      });
    }
 
    const account = await userStore.findLoginByEmail(email);
    const valid =
      password.length <= 128 &&
      (await verifyPassword(password, account?.passwordHash ?? (await getDummyHash())));
 
    // One vague message for every kind of failure
    if (!account || !account.isActive || !account.passwordHash || !valid) {
      limiter.recordFailure(email, ip);
      throw new HttpError(401, "Incorrect email or password");
    }
 
    limiter.reset(email, ip);
    await sessionStore.deleteExpired();
    await startSession(res, account.id);
    await userStore.markLogin(account.id);
    res.json({ user: await userStore.getById(account.id) });
  });
 
  router.post("/logout", requireSession, async (req, res) => {
    await sessionStore.delete(req.sessionHash);
    res.setHeader("Set-Cookie", clearedCookie(config.cookieSecure));
    res.status(204).end();
  });
 
  router.get("/me", requireSession, (req, res) => {
    res.json({ user: req.user });
  });
 
  router.post("/change-password", requireSession, async (req, res) => {
    const { currentPassword, newPassword } = req.body ?? {};
    if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
      throw new HttpError(400, "Send currentPassword and newPassword");
    }
 
    const account = await userStore.findLoginById(req.user.id);
    if (!(await verifyPassword(currentPassword, account?.passwordHash))) {
      throw new HttpError(400, "Your current password is not correct");
    }
    const problem = validatePassword(newPassword);
    if (problem) {
      throw new HttpError(400, problem);
    }
    if (newPassword === currentPassword) {
      throw new HttpError(400, "Choose a password you have not used just now");
    }
 
    await userStore.setPassword(req.user.id, await hashPassword(newPassword), false);
    // Anyone else who was signed in with the old password is signed out
    await sessionStore.deleteAllForUser(req.user.id, req.sessionHash);
    res.json({ user: await userStore.getById(req.user.id) });
  });
 
  return router;
}