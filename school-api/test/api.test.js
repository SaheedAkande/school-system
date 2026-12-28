// The students API, used by a signed-in ADMINISTRATOR.
// (Permissions for the other roles are tested in permissions.test.js.)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { CLIENT, startTestApp } from "../support/testApp.js";
 
let app;
let admin; // the admin's cookie
 
before(async () => {
  app = await startTestApp();
  admin = await app.login("admin@myschool.test", "ChangeMe-Admin-1");
});
 
after(async () => {
  await app.stop();
});
 
// A small helper so each test stays short
const api = (method, urlPath, body, headers) =>
  app.call(method, urlPath, { body, headers, cookie: admin });
 
const GOOD = { name: "Test Student", scores: [95, 95, 95, 95, 95] };
 
test("GET /api/health says ok, even without signing in", async () => {
  const res = await app.call("GET", "/api/health");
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
  assert.equal(res.body.classSize, 8);
  assert.equal(res.body.students[0].name, "Sofia Rossi");
  assert.equal(res.body.students[0].position, 1);
  assert.equal(res.body.students[0].total, 439);
});
 
test("search filters but keeps the true class position", async () => {
  const res = await api("GET", "/api/students?search=mei");
  assert.equal(res.body.students.length, 1);
  assert.equal(res.body.students[0].name, "Mei Lin");
  assert.equal(res.body.students[0].position, 5);
  assert.equal(res.body.classSize, 8);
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
  const response = await fetch(app.baseUrl + "/api/students", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: admin },
    body: "{oops"
  });
  assert.equal(response.status, 400);
  const body = await response.json();
  assert.equal(body.error, "Request body is not valid JSON");
});
 
test("POST with no body at all gives 400, not a crash", async () => {
  const response = await fetch(app.baseUrl + "/api/students", {
    method: "POST",
    headers: { Cookie: admin }
  });
  assert.equal(response.status, 400);
});
 
test("PUT updates a student, and 404s for an unknown one", async () => {
  const res = await api("PUT", "/api/students/s8", { name: "Oliver Smith", scores: [90, 90, 90, 90, 90] });
  assert.equal(res.status, 200);
  assert.equal(res.body.student.total, 450);
  assert.equal(res.body.student.position, 1);
 
  const missing = await api("PUT", "/api/students/nope", GOOD);
  assert.equal(missing.status, 404);
 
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
 
test("CORS: allowed origin gets the headers, others do not", async () => {
  const allowed = await api("GET", "/api/health", undefined, { Origin: CLIENT });
  assert.equal(allowed.headers.get("access-control-allow-origin"), CLIENT);
  assert.equal(allowed.headers.get("access-control-allow-credentials"), "true");
 
  const stranger = await api("GET", "/api/health", undefined, { Origin: "http://evil.example" });
  assert.equal(stranger.headers.get("access-control-allow-origin"), null);
});
 
test("CORS: the preflight OPTIONS request is answered", async () => {
  const response = await fetch(app.baseUrl + "/api/students", {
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