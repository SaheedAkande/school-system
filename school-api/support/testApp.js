// Starts the whole API on a free port, backed by the test database.
import http from "node:http";
import { createApp } from "../src/app.js";
import { createLoginLimiter } from "../src/auth/loginLimiter.js";
import { createSandboxProvider } from "../src/payments/provider.js";
import { createStores } from "../src/store/index.js";
import { createTestPool, resetAndSeed } from "./testDb.js";
 
export const CLIENT = "http://localhost:5173";
export const WEBHOOK_SECRET = "test-webhook-secret";
export const provider = createSandboxProvider({ secret: WEBHOOK_SECRET });
 
export async function startTestApp({ makeLimiter = () => createLoginLimiter() } = {}) {
  const pool = await createTestPool();
 
  // Resetting the database creates NEW school rows with new ids. The stores
  // remember things per school, so after every reset we build fresh ones.
  let handler;
  async function reset(options) {
    await resetAndSeed(pool, options);
    handler = createApp({
      stores: createStores(pool),
      clientOrigin: CLIENT,
      limiter: makeLimiter(),
      paymentProvider: provider,
      logRequests: false
    });
  }
  await reset();
 
  const server = http.createServer((req, res) => handler(req, res));
  await new Promise((resolve) => server.listen(0, resolve)); // port 0 = any free port
  const baseUrl = "http://localhost:" + server.address().port;
 
  // Sends a request. Pass { cookie } to act as a signed-in user.
  async function call(method, urlPath, { body, cookie, headers = {} } = {}) {
    const hasBody = body !== undefined;
    const response = await fetch(baseUrl + urlPath, {
      method,
      headers: {
        ...(hasBody ? { "Content-Type": "application/json" } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers
      },
      body: hasBody ? JSON.stringify(body) : undefined
    });
    const text = await response.text();
    return {
      status: response.status,
      headers: response.headers,
      setCookie: response.headers.getSetCookie(),
      body: text ? JSON.parse(text) : null
    };
  }
 
  // Signs in to a school and returns the cookie to send later, like "sid=abc"
  async function login(email, password, school = "my-school") {
    const res = await call("POST", "/api/auth/login", { body: { school, email, password } });
    if (res.status !== 200) {
      throw new Error("Login failed for " + email + " at " + school + ": " + res.status);
    }
    return res.setCookie[0].split(";")[0];
  }
 
  // Shorthand: act as a signed-in person
  const as = (cookie, method, path, body) => call(method, path, { cookie, body });
 
  // Signs in all the demo people of the sample school (and Hilltop, if it exists)
  async function demoPeople({ hilltop = false } = {}) {
    const people = {
      admin: await login("admin@myschool.test", "ChangeMe-Admin-1"),
      ada: await login("ada@myschool.test", "ChangeMe-Teacher-1"),   // teaches all of Grade 6A
      tom: await login("tom@myschool.test", "ChangeMe-Teacher-2"),   // Maths and English, Grade 6B
      parent: await login("khan@myschool.test", "ChangeMe-Parent-1"), // parent of Amina (s1)
      student: await login("amina@myschool.test", "ChangeMe-Student-1")
    };
    if (hilltop) {
      people.bAdmin = await login("admin@hilltop.test", "Hilltop-Admin-123", "hilltop");
      people.bTeacher = await login("tess@hilltop.test", "Hilltop-Teacher-123", "hilltop");
      people.bParent = await login("ali@hilltop.test", "Hilltop-Parent-123", "hilltop");
    }
    return people;
  }
 
  // Looks up the id of a class by its name, in a school
  async function classId(cookie, name) {
    const res = await call("GET", "/api/classes", { cookie });
    return res.body.classes.find((c) => c.name === name)?.id;
  }
 
  async function stop() {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
 
  return { call, as, login, demoPeople, classId, reset, stop, pool, baseUrl };
}