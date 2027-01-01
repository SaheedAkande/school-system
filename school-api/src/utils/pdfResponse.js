// Sends PDF bytes as a download or a preview. The file name is made safe first:
// a name with a quote or a new line must never reach a response header.
export function sendPdf(res, bytes, fileName) {
  const safe = String(fileName).replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "document.pdf";
  res.statusCode = 200;
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", 'inline; filename="' + safe + '"');
  res.setHeader("Cache-Control", "private, no-store"); // report cards and receipts are private
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(Buffer.from(bytes));
}