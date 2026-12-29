import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createLoginLimiter } from "../src/auth/loginLimiter.js";
import { CLIENT, startTestApp } from "../support/testApp.js";
 
let app;
 
before(async () => {
  app = await startTestApp({ makeLimiter: () => createLoginLimiter({ maxFailures: 3 }) });
});
 
after(async () => {
  await app.stop();
});
 
// Every test starts with fresh data, and nobody is signed in
beforeEach(async () => {
  await app.reset();
});
 
const ADMIN = ["admin@myschool.test", "ChangeMe-Admin-1"];
 
test("logging in sets a locked-down cookie and returns the user, never the hash", async () => {
  const res = await app.call("POST", "/api/auth/login", {body: { school: "my-school", email: ADMIN[0], password: ADMIN[1] } });
  assert.equal(res.status, 200);
  assert.equal(res.body.user.email, "admin@myschool.test");
  assert.equal(res.body.user.role, "admin");
  assert.equal(JSON.stringify(res.body).includes("scrypt"), false);
  assert.equal(JSON.stringify(res.body).includes("password"), false);
 
  const cookie = res.setCookie[0];
  assert.match(cookie, /^sid=/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Path=\//);
  assert.match(cookie, /Max-Age=28800/);
});
 
test("the email is matched ignoring upper and lower case", async () => {
  const res = await app.call("POST", "/api/auth/login", { body: { school: "my-school", email: ADMIN[0], password: ADMIN[1] } });
  assert.equal(res.status, 200);
});
 
test("wrong password and unknown email give the SAME vague answer", async () => {
 const wrong = await app.call("POST", "/api/auth/login", { body: { school: "my-school", email: ADMIN[0], password: "not-the-password" } });
const unknown = await app.call("POST", "/api/auth/login", { body: { school: "my-school", email: "nobody@myschool.test", password: "whatever-123" } });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.deepEqual(wrong.body, unknown.body);
  assert.equal(wrong.body.error, "Incorrect school code, email or password");
  assert.equal(wrong.setCookie.length, 0);
});
 
test("a login with missing or non-text fields is a 400", async () => {
  assert.equal((await app.call("POST", "/api/auth/login", { body: {} })).status, 400);
  assert.equal((await app.call("POST", "/api/auth/login", { body: { email: ["a"], password: 1 } })).status, 400);
});
 
test("/me needs a cookie, and the cookie shows who you are", async () => {
  assert.equal((await app.call("GET", "/api/auth/me")).status, 401);
  const cookie = await app.login(...ADMIN);
  const me = await app.call("GET", "/api/auth/me", { cookie });
  assert.equal(me.status, 200);
  assert.equal(me.body.user.name, "Grace Admin");
});
 
test("the database stores only a HASH of the session token", async () => {
  const cookie = await app.login(...ADMIN);
  const token = cookie.split("=")[1];
  const rows = (await app.pool.query("SELECT id FROM sessions")).rows;
  assert.equal(rows.length, 1);
  assert.notEqual(rows[0].id, token);
  assert.equal(rows[0].id.length, 64);
});
 
test("passwords are stored as salted hashes, never as text", async () => {
  const rows = (await app.pool.query("SELECT password_hash FROM users")).rows;
  assert.equal(rows.length, 4);
  for (const row of rows) {
    assert.ok(row.password_hash.startsWith("scrypt$"));
    assert.ok(!row.password_hash.includes("ChangeMe"));
  }
});
 
test("logging out ends the session, even if the old cookie is replayed", async () => {
  const cookie = await app.login(...ADMIN);
  const out = await app.call("POST", "/api/auth/logout", { cookie });
  assert.equal(out.status, 204);
  assert.match(out.setCookie[0], /Max-Age=0/);
 
  // The attacker (or the user) replays the old cookie: it no longer works
  assert.equal((await app.call("GET", "/api/auth/me", { cookie })).status, 401);
});
 
test("an expired session no longer works", async () => {
  const cookie = await app.login(...ADMIN);
  assert.equal((await app.call("GET", "/api/auth/me", { cookie })).status, 200);
  await app.pool.query("UPDATE sessions SET expires_at = '2000-01-01T00:00:00.000Z'");
  assert.equal((await app.call("GET", "/api/auth/me", { cookie })).status, 401);
});
 
test("a made-up cookie does nothing", async () => {
  const res = await app.call("GET", "/api/auth/me", { cookie: "sid=totally-made-up-token" });
  assert.equal(res.status, 401);
});
 
test("a deactivated user is signed out immediately and cannot sign back in", async () => {
  const teacher = await app.login("ada@myschool.test", "ChangeMe-Teacher-1");
  const admin = await app.login(...ADMIN);
  const list = await app.call("GET", "/api/users", { cookie: admin });
  const ada = list.body.users.find((u) => u.email === "ada@myschool.test");
 
  const off = await app.call("POST", "/api/users/" + ada.id + "/active", { cookie: admin, body: { active: false } });
  assert.equal(off.status, 200);
 
  assert.equal((await app.call("GET", "/api/auth/me", { cookie: teacher })).status, 401);
  const again = await app.call("POST", "/api/auth/login", { body: { school: "my-school", email: "ada@myschool.test", password: "ChangeMe-Teacher-1" } });
  assert.equal(again.status, 401);
});
 
test("too many wrong passwords locks the account for a while, even for the right one", async () => {
  for (let i = 0; i < 3; i++) {
    const res = await app.call("POST", "/api/auth/login", { body: { school: "my-school", email: "khan@myschool.test", password: "wrong-password-" + i } });
    assert.equal(res.status, 401);
  }
  const locked = await app.call("POST", "/api/auth/login", { body: { school: "my-school", email: "khan@myschool.test", password: "ChangeMe-Parent-1" } });
  assert.equal(locked.status, 429);
  assert.ok(Number(locked.headers.get("retry-after")) > 0);
  assert.equal(locked.setCookie.length, 0);
});
 
test("changing your password: needs the old one, rules apply, old password stops working", async () => {
  const cookie = await app.login("amina@myschool.test", "ChangeMe-Student-1");
  const change = (body) => app.call("POST", "/api/auth/change-password", { cookie, body });
 
  assert.equal((await change({ currentPassword: "wrong-current-pw", newPassword: "A-brand-new-password-9" })).status, 400);
  assert.equal((await change({ currentPassword: "ChangeMe-Student-1", newPassword: "short" })).status, 400);
  assert.equal((await change({ currentPassword: "ChangeMe-Student-1", newPassword: "ChangeMe-Student-1" })).status, 400);
 
  const ok = await change({ currentPassword: "ChangeMe-Student-1", newPassword: "A-brand-new-password-9" });
  assert.equal(ok.status, 200);
 
  const oldLogin = await app.call("POST", "/api/auth/login", { body: { school: "my-school", email: "amina@myschool.test", password: "ChangeMe-Student-1" } });
  assert.equal(oldLogin.status, 401);
  const newLogin = await app.call("POST", "/api/auth/login", { body: { school: "my-school", email: "amina@myschool.test", password: "A-brand-new-password-9" } });
  assert.equal(newLogin.status, 200);
});
 
test("changing your password signs out your OTHER sessions", async () => {
  const laptop = await app.login("amina@myschool.test", "ChangeMe-Student-1");
  const phone = await app.login("amina@myschool.test", "ChangeMe-Student-1");
 
  await app.call("POST", "/api/auth/change-password", {
    cookie: laptop,
    body: { currentPassword: "ChangeMe-Student-1", newPassword: "A-brand-new-password-9" }
  });
 
  assert.equal((await app.call("GET", "/api/auth/me", { cookie: laptop })).status, 200);
  assert.equal((await app.call("GET", "/api/auth/me", { cookie: phone })).status, 401);
});
 
test("a user created by an admin must change the password before doing anything else", async () => {
  const admin = await app.login(...ADMIN);
  const made = await app.call("POST", "/api/users", {
    cookie: admin,
    body: { name: "New Teacher", email: "new@myschool.test", role: "teacher", password: "Temporary-Pass-123" }
  });
  assert.equal(made.status, 201);
  assert.equal(made.body.user.mustChangePassword, true);
 
  const cookie = await app.login("new@myschool.test", "Temporary-Pass-123");
  const blocked = await app.call("GET", "/api/students", { cookie });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.code, "PASSWORD_CHANGE_REQUIRED");
 
  // /me still works, so the app can show the "change password" screen
  assert.equal((await app.call("GET", "/api/auth/me", { cookie })).body.user.mustChangePassword, true);
 
  const change = await app.call("POST", "/api/auth/change-password", {
    cookie, body: { currentPassword: "Temporary-Pass-123", newPassword: "My-own-secret-phrase-7" }
  });
  assert.equal(change.status, 200);
  assert.equal((await app.call("GET", "/api/students", { cookie })).status, 200);
});
 
test("CSRF: a request from another website is refused, even with a valid cookie", async () => {
  const cookie = await app.login(...ADMIN);
  const attack = await app.call("POST", "/api/students", {
    cookie,
    body: { name: "Planted", scores: [1, 1, 1, 1, 1] },
    headers: { Origin: "http://evil.example" }
  });
  assert.equal(attack.status, 403);
  assert.equal(attack.body.error, "Cross-site request blocked");
 
  const fromBrowser = await app.call("POST", "/api/students", {
    cookie,
    body: { name: "Legit", scores: [1, 1, 1, 1, 1] },
    headers: { Origin: CLIENT }
  });
  assert.equal(fromBrowser.status, 201);
 
  const crossSiteNoOrigin = await app.call("DELETE", "/api/students/s1", {
    cookie, headers: { "Sec-Fetch-Site": "cross-site" }
  });
  assert.equal(crossSiteNoOrigin.status, 403);
});