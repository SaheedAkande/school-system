// The basics of the API, used by a signed-in ADMINISTRATOR of the sample school.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { CLIENT, startTestApp } from "../support/testApp.js";
 
let app;
let admin;
 
before(async () => {
  app = await startTestApp();
  admin = await app.login("admin@myschool.test", "ChangeMe-Admin-1");
});
 
after(async () => {
  await app.stop();
});
 
const api = (method, urlPath, body, headers) =>
  app.call(method, urlPath, { body, headers, cookie: admin });
 
test("GET /api/health says ok, even without signing in", async () => {
  const res = await app.call("GET", "/api/health");
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { status: "ok" });
});
 
test("GET /api/school returns the school and the current term", async () => {
  const res = await api("GET", "/api/school");
  assert.deepEqual(res.body.school, { name: "My School", term: "First Term", currency: "USD" });
});
 
test("GET /api/students lists every student with their class", async () => {
  const res = await api("GET", "/api/students");
  assert.equal(res.status, 200);
  assert.equal(res.body.students.length, 8);
  const amina = res.body.students.find((s) => s.id === "s1");
  assert.equal(amina.name, "Amina Khan");
  assert.equal(amina.className, "Grade 6A");
  assert.equal(res.body.students.find((s) => s.id === "s5").className, "Grade 6B");
});
 
test("search finds students by part of their name", async () => {
  const res = await api("GET", "/api/students?search=mei");
  assert.deepEqual(res.body.students.map((s) => s.name), ["Mei Lin"]);
});
 
test("POST adds a student, with or without a class", async () => {
  const classes = await api("GET", "/api/classes");
  const sixA = classes.body.classes.find((c) => c.name === "Grade 6A");
 
  const withClass = await api("POST", "/api/students", { name: "  Ada Lovelace ", classId: sixA.id });
  assert.equal(withClass.status, 201);
  assert.equal(withClass.body.student.name, "Ada Lovelace");
  assert.equal(withClass.body.student.className, "Grade 6A");
 
  const without = await api("POST", "/api/students", { name: "No Class Yet" });
  assert.equal(without.status, 201);
  assert.equal(without.body.student.classId, null);
 
  const list = await api("GET", "/api/students");
  assert.equal(list.body.students.length, 10);
  await api("DELETE", "/api/students/" + withClass.body.student.id);
  await api("DELETE", "/api/students/" + without.body.student.id);
});
 
test("POST rejects bad input with 400", async () => {
  const cases = [{}, { name: "" }, { name: "   " }, { name: 123 }, { name: "x".repeat(101) }, { name: "Ok", classId: "ghost" }, { name: "Ok", classId: 5 }];
  for (const body of cases) {
    const res = await api("POST", "/api/students", body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.equal(typeof res.body.error, "string");
  }
  assert.equal((await api("GET", "/api/students")).body.students.length, 8);
});
 
test("POST with broken JSON gives 400, and with no body gives 400", async () => {
  const broken = await fetch(app.baseUrl + "/api/students", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: admin },
    body: "{oops"
  });
  assert.equal(broken.status, 400);
  assert.equal((await broken.json()).error, "Request body is not valid JSON");
 
  const empty = await fetch(app.baseUrl + "/api/students", { method: "POST", headers: { Cookie: admin } });
  assert.equal(empty.status, 400);
});
 
test("PUT renames a student, and 404s for an unknown one", async () => {
  const res = await api("PUT", "/api/students/s8", { name: "Oliver J. Smith" });
  assert.equal(res.status, 200);
  assert.equal((await api("GET", "/api/students/s8")).body.student.name, "Oliver J. Smith");
  assert.equal((await api("PUT", "/api/students/nope", { name: "X" })).status, 404);
  assert.equal((await api("PUT", "/api/students/s8", { name: "" })).status, 400);
  await api("PUT", "/api/students/s8", { name: "Oliver Smith" });
});
 
test("DELETE removes a student and all their records", async () => {
  const created = await api("POST", "/api/students", { name: "Short Stay" });
  const id = created.body.student.id;
 
  assert.equal((await api("DELETE", "/api/students/" + id)).status, 204);
  assert.equal((await api("GET", "/api/students/" + id)).status, 404);
  assert.equal((await api("DELETE", "/api/students/" + id)).status, 404);
});
 
test("GET one student returns their details and class", async () => {
  const res = await api("GET", "/api/students/s3");
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.student, { id: "s3", name: "Sofia Rossi", classId: res.body.student.classId, className: "Grade 6A" });
  assert.equal((await api("GET", "/api/students/nope")).status, 404);
});
 
test("an unknown route gives a JSON 404", async () => {
  const res = await api("GET", "/api/nothing");
  assert.equal(res.status, 404);
  assert.match(res.body.error, /Route not found/);
});
 
test("CORS: allowed origin gets the headers, others do not; preflight is answered", async () => {
  const allowed = await api("GET", "/api/health", undefined, { Origin: CLIENT });
  assert.equal(allowed.headers.get("access-control-allow-origin"), CLIENT);
  assert.equal(allowed.headers.get("access-control-allow-credentials"), "true");
 
  const stranger = await api("GET", "/api/health", undefined, { Origin: "http://evil.example" });
  assert.equal(stranger.headers.get("access-control-allow-origin"), null);
 
  const preflight = await fetch(app.baseUrl + "/api/students", {
    method: "OPTIONS",
    headers: { Origin: CLIENT, "Access-Control-Request-Method": "POST" }
  });
  assert.equal(preflight.status, 204);
});
 
test("the server does not advertise that it uses Express", async () => {
  const res = await api("GET", "/api/health");
  assert.equal(res.headers.get("x-powered-by"), null);
});