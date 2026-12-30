import express from "express";
import { termFrom } from "../auth/access.js";
import { requireAuth } from "../middleware/auth.js";
 
// "My view": the students THIS person is allowed to see, with their class.
// Administrators see everyone, teachers the students in their classes,
// a parent their children, and a student themselves.
export function meRouter() {
  const router = express.Router();
  router.use(requireAuth);
 
  router.get("/students", async (req, res) => {
    const term = await termFrom(req);
    const all = await req.db.students.listWithClasses(term.id);
    const user = req.user;
 
    let students = [];
    if (user.role === "admin") {
      students = all;
    } else if (user.role === "parent") {
      students = all.filter((s) => user.childIds.includes(s.id));
    } else if (user.role === "student") {
      students = all.filter((s) => s.id === user.studentId);
    } else if (user.role === "teacher") {
      const mine = await req.db.academics.teacherClassIds(user.id);
      students = all.filter((s) => s.classId && mine.includes(s.classId));
    }
    res.json({ students, term: { id: term.id, name: term.name } });
  });
 
  return router;
}