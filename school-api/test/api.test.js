import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import { createApp } from "../src/app.js";
import { createStudentStore } from "../src/store/studentStore.js";
import { config } from "../src/config.js";

const CLIENT = "http://localhost:5173";
let server;
let baseUrl;
let tempDir;

before(async () => {
  tempDir = await mkdtemp(path.join(os.tmpdir(), "school-api-"));
  const store = createStudentStore({
    dbPath: path.join(tempDir, "db.json"),
    seedPath: config.seedPath
  });
  await store.init();

  const app = createApp({ store, clientOrigin: CLIENT, logRequests: false });
  await new Promise((resolve) => {
    server = app.listen(0, resolve); // port 0 = pick any free port
  });
  baseUrl = "http://localhost:" + server.address().port;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await rm(tempDir, { recursive: true, force: true });
});

// A small helper so each test stays short
async function api(method, urlPath, body, extraHeaders = {}) {
  const hasBody = body !== undefined;
  const response = await fetch(baseUrl + urlPath, {
    method,
    headers: hasBody ? { "Content-Type": "application/json", ...extraHeaders } : extraHeaders,
    body: hasBody ? JSON.stringify(body) : undefined
  });
  const text = await response.text();
  return {
    status: response.status,
    headers: response.headers,
    body: text ? JSON.parse(text) : null
  };
}

const GOOD = { name: "Test Student", scores: [95, 95, 95, 95, 95] };

test("GET /api/health says ok", async () => {
  const res = await api("GET", "/api/health");
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { status: "ok" });
});

test("GET /api/school returns the school and term", async () => {
  const res = await api("GET", "/api/school");
  assert.equal(res.body.school.name, "My School");
  assert.equal(res.body.school.term, "First Term");
});

test("GET /api/students returns the ranked class", async () => {
  const res = await api("GET", "/api/students");
  assert.equal(res.status, 200);
  assert.equal(res.body.students.length, 8);
  assert.equal(res.body.students[0].name, "Sofia Rossi");
  assert.equal(res.body.students[0].position, 1);
  assert.equal(res.body.students[0].total, 439);
});

test("search filters but keeps the true class position", async () => {
  const res = await api("GET", "/api/students?search=mei");
  assert.equal(res.body.students.length, 1);
  assert.equal(res.body.students[0].name, "Mei Lin");
  assert.equal(res.body.students[0].position, 5);
});

test("GET /api/students/:id returns one student", async () => {
  const res = await api("GET", "/api/students/s3");
  assert.equal(res.status, 200);
  assert.equal(res.body.student.name, "Sofia Rossi");
  assert.equal(res.body.student.grade, "A");
});

test("GET an unknown student gives 404 with a message", async () => {
  const res = await api("GET", "/api/students/nope");
  assert.equal(res.status, 404);
  assert.equal(res.body.error, "Student not found");
});

test("POST creates a student, who then appears in the ranking", async () => {
  const res = await api("POST", "/api/students", GOOD);
  assert.equal(res.status, 201);
  assert.equal(res.body.student.position, 1);
  assert.equal(res.body.student.total, 475);

  const list = await api("GET", "/api/students");
  assert.equal(list.body.students.length, 9);

  // clean up so other tests see the original class
  const del = await api("DELETE", "/api/students/" + res.body.student.id);
  assert.equal(del.status, 204);
});

test("POST rejects bad input with 400", async () => {
  const cases = [
    {},
    { name: "No scores" },
    { name: "", scores: [1, 2, 3, 4, 5] },
    { name: "Too few", scores: [1, 2] },
    { name: "Too high", scores: [101, 50, 50, 50, 50] },
    { name: "Text score", scores: ["90", 50, 50, 50, 50] },
    { name: 123, scores: [1, 2, 3, 4, 5] }
  ];
  for (const body of cases) {
    const res = await api("POST", "/api/students", body);
    assert.equal(res.status, 400, "expected 400 for " + JSON.stringify(body));
    assert.equal(typeof res.body.error, "string");
  }
  const list = await api("GET", "/api/students");
  assert.equal(list.body.students.length, 8);
});

test("POST with broken JSON gives 400", async () => {
  const response = await fetch(baseUrl + "/api/students", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{oops"
  });
  assert.equal(response.status, 400);
  const body = await response.json();
  assert.equal(body.error, "Request body is not valid JSON");
});

test("POST with no body at all gives 400, not a crash", async () => {
  const response = await fetch(baseUrl + "/api/students", { method: "POST" });
  assert.equal(response.status, 400);
});

test("PUT updates a student, and 404s for an unknown one", async () => {
  const res = await api("PUT", "/api/students/s8", { name: "Oliver Smith", scores: [90, 90, 90, 90, 90] });
  assert.equal(res.status, 200);
  assert.equal(res.body.student.total, 450);
  assert.equal(res.body.student.position, 1); // 450 beats Sofia's 439

  const missing = await api("PUT", "/api/students/nope", GOOD);
  assert.equal(missing.status, 404);

  // put the original scores back
  await api("PUT", "/api/students/s8", { name: "Oliver Smith", scores: [35, 44, 39, 52, 48] });
});

test("DELETE removes a student, and 404s the second time", async () => {
  const created = await api("POST", "/api/students", GOOD);
  const id = created.body.student.id;

  assert.equal((await api("DELETE", "/api/students/" + id)).status, 204);
  assert.equal((await api("GET", "/api/students/" + id)).status, 404);
  assert.equal((await api("DELETE", "/api/students/" + id)).status, 404);
});

test("an unknown route gives a JSON 404", async () => {
  const res = await api("GET", "/api/teachers");
  assert.equal(res.status, 404);
  assert.match(res.body.error, /Route not found/);
});

test("CORS: allowed origin gets the header, others do not", async () => {
  const allowed = await api("GET", "/api/health", undefined, { Origin: CLIENT });
  assert.equal(allowed.headers.get("access-control-allow-origin"), CLIENT);

  const stranger = await api("GET", "/api/health", undefined, { Origin: "http://evil.example" });
  assert.equal(stranger.headers.get("access-control-allow-origin"), null);
});

test("CORS: the preflight OPTIONS request is answered", async () => {
  const response = await fetch(baseUrl + "/api/students", {
    method: "OPTIONS",
    headers: { Origin: CLIENT, "Access-Control-Request-Method": "POST" }
  });
  assert.equal(response.status, 204);
  assert.match(response.headers.get("access-control-allow-methods"), /POST/);
});

test("the server does not advertise that it uses Express", async () => {
  const res = await api("GET", "/api/health");
  assert.equal(res.headers.get("x-powered-by"), null);
});
