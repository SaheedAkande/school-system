// Fee items, billing and the balances report
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startTestApp } from "../support/testApp.js";
 
let app;
let p;
let sixA;
 
before(async () => {
  app = await startTestApp();
});
 
after(async () => {
  await app.stop();
});
 
async function fresh(options) {
  await app.reset(options);
  p = await app.demoPeople();
  sixA = await app.classId(p.admin, "Grade 6A");
}
 
beforeEach(async () => {
  await fresh({ fees: true });
});
 
const as = (...args) => app.as(...args);
const account = (id) => as(p.admin, "GET", "/api/accounts/" + id);
 
test("the term's fee items are listed with their amounts and classes", async () => {
  const res = await as(p.admin, "GET", "/api/fees/items");
  assert.equal(res.status, 200);
  assert.equal(res.body.currency, "USD");
  assert.deepEqual(res.body.items.map((i) => [i.name, i.amountMinor, i.className]), [
    ["Exam fee", 25000, null], ["Lab fee", 10000, "Grade 6A"], ["Tuition", 150000, null]
  ]);
});
 
test("only administrators may use the fee tools", async () => {
  const attempts = [
    ["GET", "/api/fees/items"], ["POST", "/api/fees/items", { name: "X", amountMinor: 100 }],
    ["DELETE", "/api/fees/items/x"], ["POST", "/api/fees/bill", {}], ["GET", "/api/fees/balances"],
    ["POST", "/api/fees/entries/x/reverse", { reason: "r" }]
  ];
  for (const cookie of [p.ada, p.parent, p.student]) {
    for (const [method, path, body] of attempts) {
      assert.equal((await as(cookie, method, path, body)).status, 403, method + " " + path);
    }
  }
});
 
test("a fee item is checked: amounts are whole numbers of the smallest unit", async () => {
  const good = { name: "Bus fee", amountMinor: 5000 };
  const bad = [
    { ...good, amountMinor: 0 }, { ...good, amountMinor: -5 }, { ...good, amountMinor: 1.5 },
    { ...good, amountMinor: "5000" }, { ...good, amountMinor: null }, { ...good, amountMinor: 2 ** 60 },
    { ...good, name: "  " }, { ...good, name: "x".repeat(81) }, { ...good, name: 7 },
    { ...good, classId: "ghost" }, { ...good, termId: "ghost" }, {}
  ];
  for (const body of bad) {
    assert.equal((await as(p.admin, "POST", "/api/fees/items", body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await as(p.admin, "POST", "/api/fees/items", { ...good, name: "tuition" })).status, 409); // names repeat in any letter case
  const made = await as(p.admin, "POST", "/api/fees/items", good);
  assert.equal(made.status, 201);
  assert.equal(made.body.item.amountMinor, 5000);
});
 
test("billing charges each pupil only for the fees that apply to them", async () => {
  // Amina is in Grade 6A: tuition, exam fee and lab fee. Mei is in 6B: no lab fee.
  const amina = (await account("s1")).body;
  assert.deepEqual(amina.entries.filter((e) => e.kind === "charge").map((e) => [e.description, e.amountMinor]).sort(),
    [["Exam fee", 25000], ["Lab fee", 10000], ["Tuition", 150000]]);
  const mei = (await account("s5")).body;
  assert.deepEqual(mei.entries.map((e) => e.description).sort(), ["Exam fee", "Tuition"]);
  assert.equal(mei.balanceMinor, 175000);
});
 
test("billing twice never charges twice, and it picks up pupils who joined since", async () => {
  const again = await as(p.admin, "POST", "/api/fees/bill", {});
  assert.deepEqual([again.body.eligible, again.body.created, again.body.skipped], [20, 0, 20]);
  assert.equal((await account("s2")).body.balanceMinor, 185000); // unchanged
 
  const newcomer = await as(p.admin, "POST", "/api/students", { name: "Late Joiner", classId: sixA });
  const third = await as(p.admin, "POST", "/api/fees/bill", {});
  assert.deepEqual([third.body.eligible, third.body.created, third.body.skipped], [23, 3, 20]);
  assert.equal((await account(newcomer.body.student.id)).body.balanceMinor, 185000);
});
 
test("a brand new school: add fees, bill them, and everyone is charged exactly once", async () => {
  await fresh({}); // no sample fees
  assert.deepEqual((await as(p.admin, "GET", "/api/fees/items")).body.items, []);
  assert.equal((await as(p.admin, "POST", "/api/fees/bill", {})).body.created, 0); // nothing to bill yet
 
  await as(p.admin, "POST", "/api/fees/items", { name: "Tuition", amountMinor: 100000 });
  const first = await as(p.admin, "POST", "/api/fees/bill", {});
  assert.deepEqual([first.body.created, first.body.skipped], [8, 0]);
  const second = await as(p.admin, "POST", "/api/fees/bill", {});
  assert.deepEqual([second.body.created, second.body.skipped], [0, 8]);
});
 
test("the balances report shows who owes what, and the total owed", async () => {
  const res = await as(p.admin, "GET", "/api/fees/balances");
  assert.equal(res.body.currency, "USD");
  const owed = Object.fromEntries(res.body.students.map((s) => [s.studentId, s.balanceMinor]));
  assert.equal(owed.s1, 85000);   // 185000 charged, 100000 paid
  assert.equal(owed.s2, 185000);
  assert.equal(owed.s5, 175000);
  assert.equal(res.body.totalOwedMinor, 85000 + 3 * 185000 + 4 * 175000);
  assert.equal(res.body.students.find((s) => s.studentId === "s1").className, "Grade 6A");
});
 
test("a fee that has been charged cannot be deleted. An unused one can", async () => {
  const items = (await as(p.admin, "GET", "/api/fees/items")).body.items;
  assert.equal((await as(p.admin, "DELETE", "/api/fees/items/" + items[0].id)).status, 409);
 
  const spare = await as(p.admin, "POST", "/api/fees/items", { name: "Spare", amountMinor: 100 });
  assert.equal((await as(p.admin, "DELETE", "/api/fees/items/" + spare.body.item.id)).status, 204);
  assert.equal((await as(p.admin, "DELETE", "/api/fees/items/" + spare.body.item.id)).status, 404);
});
 
test("a pupil with fee records cannot be deleted, because the books must stay complete", async () => {
  assert.equal((await as(p.admin, "DELETE", "/api/students/s1")).status, 409);
  assert.equal((await as(p.admin, "GET", "/api/students/s1")).status, 200);
  const clean = await as(p.admin, "POST", "/api/students", { name: "No Fees Yet" });
  assert.equal((await as(p.admin, "DELETE", "/api/students/" + clean.body.student.id)).status, 204);
});