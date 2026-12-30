import express from "express";
import { isValidDate } from "../lib/dates.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../utils/httpError.js";
 
function parseTerm(body) {
  const { name, startDate, endDate } = body ?? {};
  if (typeof name !== "string" || name.trim() === "" || name.length > 50) {
    throw new HttpError(400, "Enter a term name (up to 50 characters)");
  }
  const start = startDate ?? null;
  const end = endDate ?? null;
  if ((start !== null && !isValidDate(start)) || (end !== null && !isValidDate(end))) {
    throw new HttpError(400, "Dates must look like 2026-09-14");
  }
  if ((start === null) !== (end === null)) {
    throw new HttpError(400, "Give both a start date and an end date, or neither");
  }
  if (start !== null && start > end) {
    throw new HttpError(400, "The term cannot end before it starts");
  }
  return { name: name.trim(), startDate: start, endDate: end };
}
 
export function termsRouter() {
  const router = express.Router();
  router.use(requireAuth);
 
  router.get("/", async (req, res) => {
    res.json({ terms: await req.db.academics.listTerms() });
  });
 
  router.post("/", requireRole("admin"), async (req, res) => {
    const input = parseTerm(req.body);
    const existing = await req.db.academics.listTerms();
    if (existing.some((t) => t.name.toLowerCase() === input.name.toLowerCase())) {
      throw new HttpError(409, "There is already a term with that name");
    }
    res.status(201).json({ term: await req.db.academics.createTerm(input) });
  });
 
  // Makes this the term everyone works in from now on
  router.post("/:id/current", requireRole("admin"), async (req, res) => {
    const found = await req.db.academics.setCurrentTerm(req.params.id);
    if (!found) throw new HttpError(404, "Term not found");
    res.json({ terms: await req.db.academics.listTerms() });
  });
 
  return router;
}