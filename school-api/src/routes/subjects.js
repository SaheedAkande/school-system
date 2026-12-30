import express from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../utils/httpError.js";
 
function parseName(body) {
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (name === "" || name.length > 50) {
    throw new HttpError(400, "Enter a subject name (up to 50 characters)");
  }
  return name;
}
 
export function subjectsRouter() {
  const router = express.Router();
  router.use(requireAuth);
 
  // Everyone in the school may read the subject list
  router.get("/", async (req, res) => {
    res.json({ subjects: await req.db.academics.listSubjects() });
  });
 
  async function checkNotTaken(req, name, exceptId) {
    const subjects = await req.db.academics.listSubjects();
    const clash = subjects.some((s) => s.name.toLowerCase() === name.toLowerCase() && s.id !== exceptId);
    if (clash) throw new HttpError(409, "There is already a subject with that name");
  }
 
  router.post("/", requireRole("admin"), async (req, res) => {
    const name = parseName(req.body);
    await checkNotTaken(req, name, null);
    res.status(201).json({ subject: await req.db.academics.createSubject(name) });
  });
 
  router.put("/:id", requireRole("admin"), async (req, res) => {
    const name = parseName(req.body);
    await checkNotTaken(req, name, req.params.id);
    const found = await req.db.academics.renameSubject(req.params.id, name);
    if (!found) throw new HttpError(404, "Subject not found");
    res.json({ subject: { id: req.params.id, name } });
  });
 
  router.delete("/:id", requireRole("admin"), async (req, res) => {
    const outcome = await req.db.academics.deleteSubject(req.params.id);
    if (outcome === "not-found") throw new HttpError(404, "Subject not found");
    if (outcome === "in-use") {
      throw new HttpError(409, "Scores already exist for this subject, so it cannot be deleted");
    }
    res.status(204).end();
  });
 
  return router;
}