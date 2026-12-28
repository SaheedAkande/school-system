// Starts the whole API on a free port, backed by the test database.
import http from "node:http";
import { createApp } from "../src/app.js";
import { config } from "../src/config.js";
import { createLoginLimiter } from "../src/auth/loginLimiter.js";
import { createSessionStore } from "../src/store/sessionStore.js";
import { createStudentStore } from "../src/store/studentStore.js";
import { createUserStore } from "../src/store/userStore.js";
import { createTestPool, resetAndSeed } from "./testDb.js";
 
export const CLIENT = "http://localhost:5173";
 
export async function startTestApp({ makeLimiter = () => createLoginLimiter() } = {}) {
  const pool = await createTestPool();
 
  // The stores remember the school's id. Resetting the database creates a
  // NEW school row, so after every reset we build fresh stores and a fresh app.
  let handler;
  async function reset() {
    await resetAndSeed(pool);
 
    const store = createStudentStore({ pool, schoolSlug: config.schoolSlug });
    const userStore = createUserStore({ pool, schoolSlug: config.schoolSlug });
    const sessionStore = createSessionStore({ pool });
    await store.init();
    await userStore.init();
 
    handler = createApp({
      store,
      userStore,
      sessionStore,
      clientOrigin: CLIENT,
      limiter: makeLimiter(),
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
 
  // Signs in and returns the cookie to send on later requests, like "sid=abc"
  async function login(email, password) {
    const res = await call("POST", "/api/auth/login", { body: { email, password } });
    if (res.status !== 200) {
      throw new Error("Login failed for " + email + ": " + res.status);
    }
    return res.setCookie[0].split(";")[0];
  }
 
  async function stop() {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
 
  return { call, login, reset, stop, pool, baseUrl };
}