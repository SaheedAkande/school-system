// Starts the whole API on a free port, backed by the test database.
import http from "node:http";
import { createApp } from "../src/app.js";
import { createLoginLimiter } from "../src/auth/loginLimiter.js";
import { createSchoolStore } from "../src/store/schoolStore.js";
import { createSessionStore } from "../src/store/sessionStore.js";
import { createStudentStore } from "../src/store/studentStore.js";
import { createUserStore } from "../src/store/userStore.js";
import { createTestPool, resetAndSeed } from "./testDb.js";
 
export const CLIENT = "http://localhost:5173";
 
export async function startTestApp({ makeLimiter = () => createLoginLimiter() } = {}) {
  const pool = await createTestPool();
 
  // Resetting the database creates NEW school rows with new ids. The stores
  // remember things per school, so after every reset we build fresh ones.
  let handler;
  async function reset(options) {
    await resetAndSeed(pool, options);
    handler = createApp({
      schoolStore: createSchoolStore({ pool }),
      studentStore: createStudentStore({ pool }),
      userStore: createUserStore({ pool }),
      sessionStore: createSessionStore({ pool }),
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
 
  // Signs in to a school and returns the cookie to send later, like "sid=abc"
  async function login(email, password, school = "my-school") {
    const res = await call("POST", "/api/auth/login", { body: { school, email, password } });
    if (res.status !== 200) {
      throw new Error("Login failed for " + email + " at " + school + ": " + res.status);
    }
    return res.setCookie[0].split(";")[0];
  }
 
  async function stop() {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }
 
  return { call, login, reset, stop, pool, baseUrl };
}