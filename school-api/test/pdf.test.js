// PDF files made by the server: report cards and receipts.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { makeSafeText, receiptPdf, reportCardPdf } from "../src/pdf/documents.js";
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
  await app.reset({ fees: true, hilltop: true });
  p = await app.demoPeople({ hilltop: true });
});
 
const as = (...args) => app.as(...args);
 
// Fetches raw bytes (the normal helper expects JSON)
async function download(path, cookie) {
  const response = await fetch(app.baseUrl + path, { headers: cookie ? { Cookie: cookie } : {} });
  const bytes = new Uint8Array(await response.arrayBuffer());
  return { status: response.status, headers: response.headers, bytes };
}
const isPdf = (bytes) => Buffer.from(bytes.slice(0, 5)).toString() === "%PDF-";
 
const report = (overrides = {}) => ({
  school: "My School",
  term: { id: "t", name: "First Term" },
  class: { id: "c", name: "Grade 6A" },
  student: { id: "s", name: "Amina Khan" },
  subjects: [{ id: "1", name: "Maths" }, { id: "2", name: "English" }],
  scores: [78, null],
  total: 78, average: 78, grade: "A", remark: "Excellent", complete: false, position: 2, classSize: 4,
  attendance: { present: 5, absent: 1, late: 0, excused: 0, total: 6 },
  ...overrides
});
 
test("letters the PDF font cannot draw are replaced instead of crashing", async () => {
  const doc = await PDFDocument.create();
  const safe = makeSafeText(await doc.embedFont(StandardFonts.Helvetica));
  assert.equal(safe("Amina Khan"), "Amina Khan");
  assert.equal(safe("José Ñandú"), "José Ñandú");             // Western European letters are fine
  assert.equal(safe("Ọlá Ẹ̀dùn"), "Olá Edùn");                 // marks the font cannot draw are dropped, the rest stay
  assert.equal(safe("李小龍"), "???");                          // letters it cannot draw at all
  assert.equal(safe("A\r\nB\tC"), "A  B C");                   // a new line cannot be drawn: a space instead
  assert.equal(safe("Fun 😀"), "Fun ?");
});
 
test("a report card is a real PDF with the student's name in its properties", async () => {
  const bytes = await reportCardPdf(report(), { generatedAt: new Date("2026-11-02T08:00:00Z") });
  assert.ok(isPdf(bytes));
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 1);
  assert.equal(doc.getTitle(), "Report card: Amina Khan");
  assert.equal(doc.getAuthor(), "My School");
});
 
test("a report card with very many subjects continues on a second page", async () => {
  const subjects = Array.from({ length: 60 }, (_, i) => ({ id: String(i), name: "Subject " + i }));
  const bytes = await reportCardPdf(report({ subjects, scores: subjects.map((_, i) => (i % 7 === 0 ? null : 40 + (i % 50))) }));
  assert.ok((await PDFDocument.load(bytes)).getPageCount() >= 2);
});
 
test("any name, in any alphabet, still makes a report card and a receipt", async () => {
  for (const name of ["Ọlá Adéwálé", "李小龍", "Zoë \"The Great\" O'Brien", "Line\nBreak", "😀"]) {
    assert.ok(isPdf(await reportCardPdf(report({ student: { id: "s", name } }))), name);
  }
  const bytes = await receiptPdf({ receiptNo: 7, school: "Ọlá School", currency: "USD", student: "李小龍", amountMinor: 150050, method: "bank_transfer", reference: "rec_x", note: "Paid in full ✓", date: "2026-11-02T08:00:00Z" });
  assert.equal((await PDFDocument.load(bytes)).getTitle(), "Receipt 7");
});
 
test("a parent downloads their child's report card as a PDF", async () => {
  const res = await download("/api/students/s1/report.pdf", p.parent);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/pdf");
  assert.equal(res.headers.get("content-disposition"), 'inline; filename="report-card-Amina-Khan.pdf"');
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.ok(isPdf(res.bytes));
  const doc = await PDFDocument.load(res.bytes);
  assert.equal(doc.getTitle(), "Report card: Amina Khan");
  assert.equal(doc.getAuthor(), "My School");
});
 
test("the PDF has exactly the same access rules as the report card on screen", async () => {
  const ok = [p.admin, p.ada, p.parent, p.student];
  for (const cookie of ok) assert.equal((await download("/api/students/s1/report.pdf", cookie)).status, 200);
 
  const ghost = await as(p.parent, "GET", "/api/students/no-such-id/report");
  for (const cookie of [p.tom, p.bAdmin, p.bParent]) {
    const pdf = await download("/api/students/s1/report.pdf", cookie);
    const screen = await as(cookie, "GET", "/api/students/s1/report");
    assert.equal(pdf.status, 404);
    assert.equal(screen.status, 404);
    assert.deepEqual(JSON.parse(Buffer.from(pdf.bytes).toString()), ghost.body);
  }
  assert.equal((await download("/api/students/s1/report.pdf")).status, 401);
  assert.equal((await download("/api/students/s1/report.pdf?termId=ghost", p.admin)).status, 400);
});
 
test("a name cannot break out of the file name header", async () => {
  const made = await as(p.admin, "POST", "/api/students", { name: 'Evil "Quote"\r\nSet-Cookie: x=1' });
  assert.equal(made.status, 201);
  const res = await download("/api/students/" + made.body.student.id + "/report.pdf", p.admin);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-disposition"), /^inline; filename="[A-Za-z0-9._-]+"$/);
  assert.equal(res.headers.get("set-cookie"), null);
  assert.ok(isPdf(res.bytes));
});
 
test("a receipt can be downloaded as a PDF by the right people only", async () => {
  const paymentId = (await as(p.admin, "GET", "/api/accounts/s1")).body.entries.find((e) => e.kind === "payment").paymentId;
  for (const cookie of [p.admin, p.parent]) {
    const res = await download("/api/payments/" + paymentId + "/receipt.pdf", cookie);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "application/pdf");
    assert.equal(res.headers.get("content-disposition"), 'inline; filename="receipt-1.pdf"');
    assert.equal((await PDFDocument.load(res.bytes)).getTitle(), "Receipt 1");
  }
  assert.equal((await download("/api/payments/" + paymentId + "/receipt.pdf", p.ada)).status, 403);
  assert.equal((await download("/api/payments/" + paymentId + "/receipt.pdf", p.bAdmin)).status, 404);
  assert.equal((await download("/api/payments/" + paymentId + "/receipt.pdf")).status, 401);
});
 
test("a payment that has not succeeded has no receipt PDF", async () => {
  const started = await as(p.parent, "POST", "/api/accounts/s1/pay", { amountMinor: 1000 });
  assert.equal((await download("/api/payments/" + started.body.payment.id + "/receipt.pdf", p.parent)).status, 404);
});