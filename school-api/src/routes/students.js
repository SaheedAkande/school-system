import express from "express";
import { buildResults, validateStudent } from "../lib/grading.js";
import { canViewStudent } from "../auth/permissions.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../utils/httpError.js";
 
// Checks the JSON sent by the client. Never trust the client.
function parseStudentBody(body) {
  const { name, scores } = body ?? {};
  if (typeof name !== "string" || !Array.isArray(scores)) {
    throw new HttpError(400, 'Send JSON like { "name": "Ada", "scores": [70, 80, 90, 60, 75] }');
  }
  const problem = validateStudent(name, scores);
  if (problem) {
    throw new HttpError(400, problem);
  }
  return { name: name.trim(), scores };
}
 
export function studentsRouter() {
  const router = express.Router();
 
  // Every route below needs a signed-in user
  router.use(requireAuth);
 
  // Rank everyone, then pick one student out of the ranked list
  async function findRanked(req, id) {
    const ranked = buildResults(await req.db.students.listStudents());
    return ranked.find((student) => student.id === id) ?? null;
  }
 
  // GET /api/students  and  GET /api/students?search=mei      (staff only)
  router.get("/", requireRole("admin", "teacher"), async (req, res) => {
    const ranked = buildResults(await req.db.students.listStudents());
    const term = String(req.query.search ?? "").trim().toLowerCase();
    const students = term
      ? ranked.filter((student) => student.name.toLowerCase().includes(term))
      : ranked;
    res.json({ students, classSize: ranked.length });
  });
 
  // GET /api/students/s3
  router.get("/:id", async (req, res) => {
    // Not allowed to see it? Answer exactly as if it did not exist.
    if (!canViewStudent(req.user, req.params.id)) {
      throw new HttpError(404, "Student not found");
    }
    const student = await findRanked(req, req.params.id);
    if (!student) throw new HttpError(404, "Student not found");
    res.json({ student });
  });
 
  // POST /api/students                                          (staff only)
  router.post("/", requireRole("admin", "teacher"), async (req, res) => {
    const created = await req.db.students.createStudent(parseStudentBody(req.body));
    res.status(201).json({ student: await findRanked(req, created.id) });
  });
 
  // PUT /api/students/s3                                        (staff only)
  router.put("/:id", requireRole("admin", "teacher"), async (req, res) => {
    const updated = await req.db.students.updateStudent(req.params.id, parseStudentBody(req.body));
    if (!updated) throw new HttpError(404, "Student not found");
    res.json({ student: await findRanked(req, updated.id) });
  });
 
  // DELETE /api/students/s3                                     (admin only)
  router.delete("/:id", requireRole("admin"), async (req, res) => {
    const removed = await req.db.students.deleteStudent(req.params.id);
    if (!removed) throw new HttpError(404, "Student not found");
    res.status(204).end();
  });
 
  return router;
}