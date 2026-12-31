// Two schools, two currencies, one system: money never crosses
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { deleteSchool } from "../src/db/schools.js";
import { startTestApp } from "../support/testApp.js";
 
let app;
let p;
 
before(async () => {
  app = await startTestApp();
});
 
after(async () => {
  await app.stop();
});
 
beforeEach(async () => {
  await app.reset({ hilltop: true, fees: true });
  p = await app.demoPeople({ hilltop: true });
});
 
const as = (...args) => app.as(...args);
 
test("each school has its own fees and its own currency", async () => {
  const a = await as(p.admin, "GET", "/api/fees/items");
  const b = await as(p.bAdmin, "GET", "/api/fees/items");
  assert.equal(a.body.currency, "USD");
  assert.equal(b.body.currency, "GBP");
  assert.deepEqual(a.body.items.map((i) => i.name), ["Exam fee", "Lab fee", "Tuition"]);
  assert.deepEqual(b.body.items.map((i) => [i.name, i.amountMinor]), [["Exam fee", 10000], ["Tuition", 90000]]);
  assert.equal((await as(p.bAdmin, "GET", "/api/school")).body.school.currency, "GBP");
});
 
test("the balances report contains only the school's own pupils", async () => {
  const b = await as(p.bAdmin, "GET", "/api/fees/balances");
  assert.deepEqual(b.body.students.map((s) => s.studentId).sort(), ["h1", "h2", "h3", "h4"]);
  assert.equal(b.body.totalOwedMinor, 4 * 100000);
  assert.equal((await as(p.admin, "GET", "/api/fees/balances")).body.students.length, 8);
});
 
test("another school's accounts, payments and entries look like 'not found'", async () => {
  const entry = (await as(p.admin, "GET", "/api/accounts/s1")).body.entries[0];
  const paymentId = (await as(p.admin, "GET", "/api/accounts/s1")).body.entries.find((e) => e.kind === "payment").paymentId;
  const ghost = await as(p.bAdmin, "GET", "/api/accounts/no-such-pupil");
  const attempts = [
    ["GET", "/api/accounts/s1"],
    ["POST", "/api/accounts/s1/payments", { amountMinor: 100, method: "cash" }],
    ["POST", "/api/accounts/s1/adjustments", { amountMinor: -100, description: "hack" }],
    ["POST", "/api/fees/entries/" + entry.id + "/reverse", { reason: "hack" }],
    ["GET", "/api/payments/" + paymentId],
    ["GET", "/api/payments/" + paymentId + "/receipt"]
  ];
  for (const [method, path, body] of attempts) {
    const res = await as(p.bAdmin, method, path, body);
    assert.equal(res.status, 404, method + " " + path);
  }
  assert.deepEqual((await as(p.bAdmin, "GET", "/api/accounts/s1")).body, ghost.body);
  assert.equal((await as(p.admin, "GET", "/api/accounts/s1")).body.balanceMinor, 85000); // untouched
  assert.equal((await as(p.bParent, "GET", "/api/accounts/s1")).status, 404);
  assert.equal((await as(p.parent, "GET", "/api/accounts/h1")).status, 404);
});
 
test("billing one school never charges the other", async () => {
  await as(p.bAdmin, "POST", "/api/students", { name: "New Hilltop Pupil", classId: (await app.classId(p.bAdmin, "Grade 5")) });
  const res = await as(p.bAdmin, "POST", "/api/fees/bill", {});
  assert.deepEqual([res.body.eligible, res.body.created], [10, 2]); // 5 pupils x 2 fees; only the newcomer is new
  assert.equal((await as(p.admin, "GET", "/api/fees/balances")).body.totalOwedMinor, 85000 + 3 * 185000 + 4 * 175000);
});
 
test("receipt numbers belong to each school separately", async () => {
  const a = await as(p.admin, "POST", "/api/accounts/s2/payments", { amountMinor: 1000, method: "cash" });
  const b = await as(p.bAdmin, "POST", "/api/accounts/h1/payments", { amountMinor: 1000, method: "cash" });
  assert.equal(a.body.payment.receiptNo, 2);  // after the sample receipt 1
  assert.equal(b.body.payment.receiptNo, 1);  // Hilltop's very first
});
 
test("a fee item cannot be attached to another school's class through the API", async () => {
  const classA = await app.classId(p.admin, "Grade 6A");
  assert.equal((await as(p.bAdmin, "POST", "/api/fees/items", { name: "Sneaky", amountMinor: 100, classId: classA })).status, 400);
  assert.equal((await as(p.bAdmin, "POST", "/api/fees/items", { name: "Sneaky", amountMinor: 100, termId: "x" })).status, 400);
});
 
test("deleting a school removes its money records and leaves the other school untouched", async () => {
  await as(p.bAdmin, "POST", "/api/accounts/h1/payments", { amountMinor: 1000, method: "cash" });
  const idOf = async (slug) => (await app.pool.query("SELECT id FROM schools WHERE slug = $1", [slug])).rows[0].id;
  const [a, b] = [await idOf("my-school"), await idOf("hilltop")];
  const tables = ["fee_items", "ledger_entries", "payments", "counters"];
  const count = async (table, id) => Number((await app.pool.query("SELECT COUNT(*) AS n FROM " + table + " WHERE school_id = $1", [id])).rows[0].n);
 
  const beforeA = {};
  for (const t of tables) {
    beforeA[t] = await count(t, a);
    assert.ok((await count(t, b)) > 0, t + " should have rows before");
  }
  assert.equal(await deleteSchool(app.pool, "hilltop"), true);
  for (const t of tables) {
    assert.equal(await count(t, b), 0, t + " should be empty after");
    assert.equal(await count(t, a), beforeA[t], t + " of the other school must not change");
  }
});