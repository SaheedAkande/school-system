// The rules of the money tables, enforced by the DATABASE itself,
// and the promise that the ledger is never edited.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { startTestApp } from "../support/testApp.js";
 
let app;
let p;
let ids; // { school, term, classA, tuition, payment, ... }
 
before(async () => {
  app = await startTestApp();
});
 
after(async () => {
  await app.stop();
});
 
beforeEach(async () => {
  await app.reset({ fees: true, hilltop: true });
  p = await app.demoPeople();
  const q = async (sql, params = []) => (await app.pool.query(sql, params)).rows[0];
  ids = {
    school: (await q("SELECT id FROM schools WHERE slug = 'my-school'")).id,
    schoolB: (await q("SELECT id FROM schools WHERE slug = 'hilltop'")).id,
    term: (await q("SELECT id FROM terms WHERE school_id = (SELECT id FROM schools WHERE slug = 'my-school')")).id,
    classA: (await q("SELECT id FROM classes WHERE name = 'Grade 6A'")).id,
    classB: (await q("SELECT id FROM classes WHERE name = 'Grade 5'")).id,
    tuition: (await q("SELECT id FROM fee_items WHERE name = 'Tuition' AND school_id = (SELECT id FROM schools WHERE slug = 'my-school')")).id,
    payment: (await q("SELECT id FROM payments LIMIT 1")).id
  };
});
 
const run = (sql, params) => app.pool.query(sql, params);
const refuses = (sql, params) => assert.rejects(() => run(sql, params));
 
const ledger = (kind, amount, extra = {}) => {
  const cols = ["school_id", "student_id", "kind", "amount_minor", "description", ...Object.keys(extra)];
  const vals = [ids.school, "s2", kind, amount, "test", ...Object.values(extra)];
  return [
    "INSERT INTO ledger_entries (" + cols.join(", ") + ") VALUES (" + vals.map((_, i) => "$" + (i + 1)).join(", ") + ")",
    vals
  ];
};
 
test("the database refuses ledger entries of the wrong shape", async () => {
  await refuses(...ledger("charge", -5));            // a charge must raise the balance
  await refuses(...ledger("payment", 5));            // a payment must lower it
  await refuses(...ledger("adjustment", 0));         // zero changes nothing
  await refuses(...ledger("gift", 5));               // only four kinds exist
  await refuses(...ledger("reversal", 5));           // a reversal must say what it reverses
  const existing = (await run("SELECT id FROM ledger_entries LIMIT 1")).rows[0].id;
  await refuses(...ledger("adjustment", 5, { reverses_id: existing })); // and only reversals may do so
  await run(...ledger("adjustment", -5));            // a proper discount is fine
});
 
test("a pupil is charged each fee item once, and an entry can be reversed once", async () => {
  await refuses(...ledger("charge", 150000, { fee_item_id: ids.tuition })); // s2 already has Tuition
  const charge = (await run("SELECT id FROM ledger_entries WHERE student_id = 's2' LIMIT 1")).rows[0].id;
  await run(...ledger("reversal", -1, { reverses_id: charge }));
  await refuses(...ledger("reversal", -1, { reverses_id: charge }));
});
 
test("one ledger entry per payment, and a receipt only on a succeeded payment", async () => {
  await refuses(...ledger("payment", -1, { payment_id: ids.payment }));   // the sample payment already has its entry
  const pay = (cols) => "INSERT INTO payments (school_id, student_id, amount_minor, method, status, reference" + cols;
  await refuses(pay(") VALUES ($1, 's2', 0, 'cash', 'succeeded', 'r1')"), [ids.school]);                     // amount must be above zero
  await refuses(pay(") VALUES ($1, 's2', 5, 'barter', 'succeeded', 'r2')"), [ids.school]);                    // unknown method
  await refuses(pay(") VALUES ($1, 's2', 5, 'cash', 'maybe', 'r3')"), [ids.school]);                          // unknown status
  await refuses(pay(", receipt_no) VALUES ($1, 's2', 5, 'cash', 'pending', 'r4', 7)"), [ids.school]);          // receipt needs success
  await refuses(pay(") VALUES ($1, 's2', 5, 'cash', 'pending', $2)"), [ids.school, "seed_s1"]);               // references are unique
  await refuses(pay(", receipt_no) VALUES ($1, 's2', 5, 'cash', 'succeeded', 'r5', 1)"), [ids.school]);        // receipt 1 is taken in this school
});
 
test("fee items need a positive amount and a name, and a name is used once per term", async () => {
  const item = (name, amount) => ["INSERT INTO fee_items (school_id, term_id, name, amount_minor) VALUES ($1, $2, $3, $4)", [ids.school, ids.term, name, amount]];
  await refuses(...item("Bus", 0));
  await refuses(...item("Bus", -5));
  await refuses(...item("   ", 5));
  await refuses(...item("Tuition", 5));   // already exists this term
  await run(...item("Bus", 5));
});
 
test("the database refuses money records that mix two schools", async () => {
  // a fee item for another school's class
  await refuses("INSERT INTO fee_items (school_id, term_id, class_id, name, amount_minor) VALUES ($1, $2, $3, 'Mixed', 5)", [ids.school, ids.term, ids.classB]);
  // a ledger entry for another school's pupil
  await refuses("INSERT INTO ledger_entries (school_id, student_id, kind, amount_minor, description) VALUES ($1, 'h1', 'adjustment', 5, 'x')", [ids.school]);
  // a ledger entry that uses another school's fee item
  const hilltopFee = (await run("SELECT id FROM fee_items WHERE school_id = $1 LIMIT 1", [ids.schoolB])).rows[0].id;
  await refuses("INSERT INTO ledger_entries (school_id, student_id, kind, amount_minor, description, fee_item_id) VALUES ($1, 's2', 'charge', 5, 'x', $2)", [ids.school, hilltopFee]);
  // a payment for another school's pupil
  await refuses("INSERT INTO payments (school_id, student_id, amount_minor, method, status, reference) VALUES ($1, 'h1', 5, 'cash', 'pending', 'mix1')", [ids.school]);
});
 
test("big amounts are held exactly (BIGINT, not a 32-bit number)", async () => {
  const big = 5_000_000_000; // 50 million with two decimals. Too big for a 32-bit integer.
  await run("INSERT INTO fee_items (school_id, term_id, name, amount_minor) VALUES ($1, $2, 'Big', $3)", [ids.school, ids.term, big]);
  const items = await app.as(p.admin, "GET", "/api/fees/items");
  assert.equal(items.body.items.find((i) => i.name === "Big").amountMinor, big);
  assert.equal(Number.isInteger(items.body.items.find((i) => i.name === "Big").amountMinor), true);
});
 
test("the balance is exactly the sum of its parts, after a mix of operations", async () => {
  const admin = p.admin;
  const post = (path, body) => app.as(admin, "POST", path, body);
  const entries = (await app.as(admin, "GET", "/api/accounts/s2")).body.entries;
 
  await post("/api/accounts/s2/payments", { amountMinor: 33333, method: "cash" });
  await post("/api/accounts/s2/adjustments", { amountMinor: -777, description: "Discount" });
  await post("/api/accounts/s2/adjustments", { amountMinor: 1234, description: "Fine" });
  await post("/api/fees/entries/" + entries[0].id + "/reverse", { reason: "Test" });
 
  const statement = (await app.as(admin, "GET", "/api/accounts/s2")).body;
  const byKind = (kind) => statement.entries.filter((e) => e.kind === kind).reduce((t, e) => t + e.amountMinor, 0);
  assert.equal(byKind("charge") + byKind("payment") + byKind("adjustment") + byKind("reversal"), statement.balanceMinor);
  assert.equal(byKind("charge"), 185000);
  assert.equal(byKind("payment"), -33333);
  assert.equal(byKind("adjustment"), -777 + 1234);
  const fromDatabase = await run("SELECT SUM(amount_minor) AS total FROM ledger_entries WHERE student_id = 's2'");
  assert.equal(Number(fromDatabase.rows[0].total), statement.balanceMinor);
});
 
test("the code never updates or deletes a ledger entry", async () => {
  const files = [];
  const walk = async (folder) => {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const path = new URL(entry.name + (entry.isDirectory() ? "/" : ""), folder);
      if (entry.isDirectory()) await walk(path);
      else if (entry.name.endsWith(".js")) files.push(path);
    }
  };
  await walk(new URL("../src/", import.meta.url));
  assert.ok(files.length > 30);
 
  for (const file of files) {
    const text = await readFile(file, "utf-8");
    assert.doesNotMatch(text, /UPDATE\s+ledger_entries/i, file.pathname + " must never update a ledger entry");
    assert.doesNotMatch(text, /DELETE\s+FROM\s+ledger_entries/i, file.pathname + " must never delete a ledger entry");
    assert.doesNotMatch(text, /DELETE\s+FROM\s+payments/i, file.pathname + " must never delete a payment");
  }
});
 
test("money is never held as a decimal, in the code or the database", async () => {
  const text006 = await readFile(new URL("../migrations/006_fees.sql", import.meta.url), "utf-8");
  const migration = text006.split("\n").filter((line) => !line.trim().startsWith("--")).join("\n"); // ignore comments
  assert.doesNotMatch(migration, /\b(NUMERIC|DECIMAL|FLOAT|REAL|DOUBLE|MONEY)\b/i);
  for (const name of ["ledgerStore.js", "paymentStore.js"]) {
    const text = await readFile(new URL("../src/store/" + name, import.meta.url), "utf-8");
    assert.doesNotMatch(text, /parseFloat|toFixed/, name + " must not use decimals");
  }
});