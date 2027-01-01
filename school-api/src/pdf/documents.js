import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { formatMoney } from "../lib/money.js";
 
// Server-made PDF files: report cards and receipts.
//
// The standard PDF fonts can only draw a limited set of letters (Western European).
// A name with any other letter would make the library throw an error. So every piece
// of text goes through safeText first: letters the font cannot draw lose their marks
// (so "e with an accent" becomes "e"), and anything still unsupported becomes "?".
// To print every alphabet properly, embed a full font file: see the exercises.
const A4 = [595.28, 841.89];
const MARGIN = 50;
const NAVY = rgb(0.12, 0.23, 0.54);
const GREY = rgb(0.4, 0.45, 0.5);
const RED = rgb(0.72, 0.1, 0.1);
const LINE = rgb(0.8, 0.84, 0.88);
 
export function makeSafeText(font) {
  const supported = new Set(font.getCharacterSet());
  return (text) => {
    let out = "";
    for (const ch of String(text)) {
      if (/\s/.test(ch)) {
        out += " "; // a new line or tab cannot be drawn: use a space
        continue;
      }
      if (supported.has(ch.codePointAt(0))) {
        out += ch;
        continue;
      }
      if (/\p{M}/u.test(ch)) continue; // a loose accent mark on its own: drop it
      const plain = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      out += [...plain].every((c) => supported.has(c.codePointAt(0))) && plain !== "" ? plain : "?";
    }
    return out;
  };
}
 
async function start(title, author) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const safe = makeSafeText(font);
  doc.setTitle(safe(title));
  doc.setAuthor(safe(author));
  doc.setCreator("School Management System");
  return { doc, font, bold, safe };
}
 
// A small helper that remembers where we are on the page and starts a new page when needed
function pageWriter({ doc, font, bold, safe }) {
  let page = doc.addPage(A4);
  let y = A4[1] - MARGIN;
 
  const api = {
    get y() { return y; },
    gap(points) { y -= points; },
    ensure(space) {
      if (y - space < MARGIN) {
        page = doc.addPage(A4);
        y = A4[1] - MARGIN;
        return true;
      }
      return false;
    },
    text(text, { x = MARGIN, size = 11, bold: isBold = false, color = rgb(0.1, 0.1, 0.15), align = "left", width = 0 } = {}) {
      const f = isBold ? bold : font;
      const t = safe(text);
      let left = x;
      if (align === "right") left = x + width - f.widthOfTextAtSize(t, size);
      page.drawText(t, { x: left, y: y - size, size, font: f, color });
    },
    line(x1, x2, thickness = 0.7, color = LINE) {
      page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness, color });
    },
    box(x, w, h, fill) {
      page.drawRectangle({ x, y: y - h, width: w, height: h, color: fill });
    }
  };
  return api;
}
 
export async function reportCardPdf(report, { generatedAt = new Date() } = {}) {
  const tools = await start("Report card: " + report.student.name, report.school);
  const w = pageWriter(tools);
  const right = A4[0] - MARGIN;
  const width = right - MARGIN;
 
  w.text(report.school, { size: 20, bold: true, color: NAVY });
  w.gap(26);
  w.text("Report card", { size: 12, color: GREY });
  w.gap(28);
  w.text(report.student.name, { size: 18, bold: true });
  w.gap(24);
  w.text((report.class ? report.class.name : "Not in a class this term") + "   |   " + report.term.name, { size: 11, color: GREY });
  w.gap(30);
 
  // The scores table. If it runs onto a second page, the heading row is drawn again.
  const heading = () => {
    w.box(MARGIN, width, 22, NAVY);
    w.gap(5);
    w.text("Subject", { x: MARGIN + 8, size: 10, bold: true, color: rgb(1, 1, 1) });
    w.text("Score", { x: MARGIN, width: width - 8, align: "right", size: 10, bold: true, color: rgb(1, 1, 1) });
    w.gap(22 - 5);
  };
  heading();
  report.subjects.forEach((subject, i) => {
    if (w.ensure(26)) heading();
    const score = report.scores[i];
    w.gap(6);
    w.text(subject.name, { x: MARGIN + 8 });
    w.text(score === null ? "not entered" : String(score), {
      x: MARGIN, width: width - 8, align: "right", bold: score !== null,
      color: score !== null && score < 40 ? RED : rgb(0.1, 0.1, 0.15)
    });
    w.gap(14 + 6);
    w.line(MARGIN, right);
  });
 
  w.ensure(130);
  w.gap(18);
  const summary = [
    ["Total", String(report.total)],
    ["Average", report.average.toFixed(1)],
    ["Grade", report.grade + (report.remark ? " (" + report.remark + ")" : "")],
    ["Position in class", report.position === null ? "-" : report.position + (report.classSize ? " of " + report.classSize : "")]
  ];
  for (const [label, value] of summary) {
    w.text(label, { x: MARGIN + 8, color: GREY });
    w.text(value, { x: MARGIN, width: width - 8, align: "right", bold: true });
    w.gap(20);
  }
  if (!report.complete) {
    w.text("Some scores have not been entered yet.", { x: MARGIN + 8, size: 10, color: GREY });
    w.gap(18);
  }
 
  const a = report.attendance;
  w.gap(8);
  w.text("Attendance", { size: 12, bold: true, color: NAVY });
  w.gap(20);
  w.text("Present " + a.present + "   Late " + a.late + "   Excused " + a.excused + "   Absent " + a.absent + "   (" + a.total + " days marked)", { size: 10 });
  w.gap(40);
  w.text("Generated on " + generatedAt.toISOString().slice(0, 10), { size: 9, color: GREY });
 
  return tools.doc.save();
}
 
export async function receiptPdf(receipt) {
  const tools = await start("Receipt " + receipt.receiptNo, receipt.school);
  const w = pageWriter(tools);
  const right = A4[0] - MARGIN;
  const width = right - MARGIN;
 
  w.text(receipt.school, { size: 20, bold: true, color: NAVY });
  w.gap(30);
  w.text("Receipt no. " + receipt.receiptNo, { size: 14, bold: true });
  w.gap(30);
 
  const rows = [
    ["Received with thanks for", receipt.student],
    ["Amount", formatMoney(receipt.amountMinor, receipt.currency)],
    ["Method", receipt.method.replace("_", " ")],
    ["Date", new Date(receipt.date).toISOString().slice(0, 10)],
    ["Reference", receipt.reference]
  ];
  if (receipt.note) rows.push(["Note", receipt.note]);
  for (const [label, value] of rows) {
    w.line(MARGIN, right);
    w.gap(8);
    w.text(label, { color: GREY });
    w.text(value, { x: MARGIN, width, align: "right", bold: label === "Amount" });
    w.gap(22);
  }
  w.line(MARGIN, right);
  return tools.doc.save();
}