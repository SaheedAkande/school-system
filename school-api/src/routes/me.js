import express from "express";
import { buildResults } from "../lib/grading.js";
import { canViewStudent } from "../auth/permissions.js";
import { requireAuth } from "../middleware/auth.js";
 
// "My view": the students THIS user is allowed to see.
// Staff see everyone. A parent sees their children. A student sees themselves.
export function meRouter() {
  const router = express.Router();
  router.use(requireAuth);
 
  router.get("/students", async (req, res) => {
    // Rank the WHOLE class first, so positions are true
    const ranked = buildResults(await req.db.students.listStudents());
    const students = ranked.filter((student) => canViewStudent(req.user, student.id));
    res.json({ students, classSize: ranked.length });
  });
 
  return router;
}