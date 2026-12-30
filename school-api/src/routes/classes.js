import express from "express";
import { classFor, resolveTerm, termFrom } from "../auth/access.js";
import { isFutureDate, isValidDate, todayText } from "../lib/dates.js";
import { buildResults, isValidScore } from "../lib/grading.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../utils/httpError.js";
 
const STATUSES = ["present", "absent", "late", "excused"];
const MAX_ENTRIES = 500;
 
const brief = (term) => ({ id: term.id, name: term.name, isCurrent: term.isCurrent });
 
export function classesRouter() {
  const router = express.Router();
  router.use(requireAuth, requireRole("admin", "teacher"));
 
  // ---------- the classes themselves ----------
  router.get("/", async (req, res) => {
    const all = await req.db.academics.listClasses();
    if (req.user.role === "admin") {
      return res.json({ classes: all });
    }
    const mine = await req.db.academics.teacherClassIds(req.user.id);
    res.json({ classes: all.filter((c) => mine.includes(c.id)) });
  });
 
  router.post("/", requireRole("admin"), async (req, res) => {
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    if (name === "" || name.length > 50) {
      throw new HttpError(400, "Enter a class name (up to 50 characters)");
    }
    const existing = await req.db.academics.listClasses();
    if (existing.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      throw new HttpError(409, "There is already a class with that name");
    }
    res.status(201).json({ class: await req.db.academics.createClass(name) });
  });
 
  router.delete("/:id", requireRole("admin"), async (req, res) => {
    const outcome = await req.db.academics.deleteClass(req.params.id);
    if (outcome === "not-found") throw new HttpError(404, "Class not found");
    if (outcome === "in-use") throw new HttpError(409, "Students are still in this class");
    res.status(204).end();
  });
 
  // One class: its members this term, the subjects, and which subjects THIS
  // person may enter scores for
  router.get("/:id", async (req, res) => {
    const cls = await classFor(req, req.params.id);
    const term = await termFrom(req);
    const subjects = await req.db.academics.listSubjects();
    const students = await req.db.academics.classMembers(cls.id, term.id);
 
    const isAdmin = req.user.role === "admin";
    const mine = isAdmin
      ? subjects.map((s) => s.id)
      : await req.db.academics.teacherSubjectIds(req.user.id, cls.id);
    // Teachers may only enter scores in the current term. Administrators any term.
    const canEnterScores = mine.length > 0 && (isAdmin || term.isCurrent);
 
    res.json({ class: cls, term, subjects, students, enterableSubjectIds: canEnterScores ? mine : [] });
  });
 
  // ---------- who is in the class (administrators) ----------
  router.post("/:id/students", requireRole("admin"), async (req, res) => {
    const cls = await classFor(req, req.params.id);
    const { studentId, termId } = req.body ?? {};
    if (typeof studentId !== "string") throw new HttpError(400, "Send a studentId");
    const term = await resolveTerm(req, termId);
 
    const ok = await req.db.academics.enroll(studentId, cls.id, term.id);
    if (!ok) throw new HttpError(400, "That student does not exist");
    res.json({ students: await req.db.academics.classMembers(cls.id, term.id) });
  });
 
  router.delete("/:id/students/:studentId", requireRole("admin"), async (req, res) => {
    const cls = await classFor(req, req.params.id);
    const term = await termFrom(req);
    const current = await req.db.academics.classOfStudent(req.params.studentId, term.id);
    if (!current || current.id !== cls.id) throw new HttpError(404, "That student is not in this class");
    await req.db.academics.unenroll(req.params.studentId, term.id);
    res.status(204).end();
  });
 
  // ---------- who teaches what (administrators) ----------
  router.get("/:id/teachers", requireRole("admin"), async (req, res) => {
    const cls = await classFor(req, req.params.id);
    res.json({ assignments: await req.db.academics.listAssignments(cls.id) });
  });
 
  router.post("/:id/teachers", requireRole("admin"), async (req, res) => {
    const cls = await classFor(req, req.params.id);
    const { teacherId, subjectId } = req.body ?? {};
    if (typeof teacherId !== "string" || typeof subjectId !== "string") {
      throw new HttpError(400, "Send a teacherId and a subjectId");
    }
    const ok = await req.db.academics.assign(cls.id, teacherId, subjectId);
    if (!ok) throw new HttpError(400, "That teacher or subject does not exist");
    res.json({ assignments: await req.db.academics.listAssignments(cls.id) });
  });
 
  router.delete("/:id/teachers/:teacherId/:subjectId", requireRole("admin"), async (req, res) => {
    const cls = await classFor(req, req.params.id);
    const removed = await req.db.academics.unassign(cls.id, req.params.teacherId, req.params.subjectId);
    if (!removed) throw new HttpError(404, "Assignment not found");
    res.status(204).end();
  });
 
  // ---------- the broadsheet ----------
  router.get("/:id/broadsheet", async (req, res) => {
    const cls = await classFor(req, req.params.id);
    const term = await termFrom(req);
    const data = await req.db.scores.classScores(cls.id, term.id);
    const students = buildResults(data.students);
    res.json({ class: cls, term: brief(term), subjects: data.subjects, students, classSize: students.length });
  });
 
  // ---------- the score sheet: one subject, the whole class ----------
  async function knownSubject(req, subjectId) {
    const subjects = await req.db.academics.listSubjects();
    const subject = typeof subjectId === "string" ? subjects.find((s) => s.id === subjectId) : null;
    if (!subject) throw new HttpError(400, "Unknown subject");
    return subject;
  }
 
  async function requireTeachesSubject(req, cls, subjectId) {
    if (req.user.role === "admin") return;
    const mine = await req.db.academics.teacherSubjectIds(req.user.id, cls.id);
    if (!mine.includes(subjectId)) {
      throw new HttpError(403, "You are not assigned to teach that subject to this class");
    }
  }
 
  router.get("/:id/sheet", async (req, res) => {
    const cls = await classFor(req, req.params.id);
    const term = await termFrom(req);
    const subject = await knownSubject(req, req.query.subjectId);
    await requireTeachesSubject(req, cls, subject.id);
    const students = await req.db.scores.getSheet(cls.id, subject.id, term.id);
    res.json({ class: cls, term: brief(term), subject, students });
  });
 
  router.put("/:id/sheet", async (req, res) => {
    const cls = await classFor(req, req.params.id);
    const { subjectId, termId, scores } = req.body ?? {};
    const term = await resolveTerm(req, termId);
    const subject = await knownSubject(req, subjectId);
    await requireTeachesSubject(req, cls, subject.id);
    if (req.user.role !== "admin" && !term.isCurrent) {
      throw new HttpError(403, "Teachers can only enter scores for the current term");
    }
 
    if (!Array.isArray(scores) || scores.length === 0 || scores.length > MAX_ENTRIES) {
      throw new HttpError(400, "Send a list of scores, like { studentId, value }");
    }
    const members = new Set((await req.db.academics.classMembers(cls.id, term.id)).map((m) => m.id));
    const seen = new Set();
    const entries = [];
    for (const entry of scores) {
      const studentId = entry?.studentId;
      const value = entry?.value;
      if (typeof studentId !== "string" || !members.has(studentId)) {
        throw new HttpError(400, "Every score must be for a student in this class");
      }
      if (seen.has(studentId)) throw new HttpError(400, "A student appears twice");
      if (value !== null && !isValidScore(value)) {
        throw new HttpError(400, "Scores are whole numbers from 0 to 100 (or empty)");
      }
      seen.add(studentId);
      entries.push({ studentId, value });
    }
 
    await req.db.scores.saveSheet(subject.id, term.id, entries);
    res.json({ students: await req.db.scores.getSheet(cls.id, subject.id, term.id) });
  });
 
  // ---------- the attendance register ----------
  router.get("/:id/attendance", async (req, res) => {
    const cls = await classFor(req, req.params.id);
    const term = await termFrom(req);
    const date = req.query.date ?? todayText();
    if (!isValidDate(date)) throw new HttpError(400, "The date must look like 2026-10-14");
    const students = await req.db.attendance.register(cls.id, term.id, date);
    res.json({ class: cls, date, students });
  });
 
  router.put("/:id/attendance", async (req, res) => {
    const cls = await classFor(req, req.params.id);
    const { date, termId, marks } = req.body ?? {};
    if (!isValidDate(date)) throw new HttpError(400, "The date must look like 2026-10-14");
    if (isFutureDate(date)) throw new HttpError(400, "You cannot take the register for a future day");
    const term = await resolveTerm(req, termId);
    if (req.user.role !== "admin" && !term.isCurrent) {
      throw new HttpError(403, "Teachers can only take the register in the current term");
    }
 
    if (!Array.isArray(marks) || marks.length === 0 || marks.length > MAX_ENTRIES) {
      throw new HttpError(400, "Send a list of marks, like { studentId, status }");
    }
    const members = new Set((await req.db.academics.classMembers(cls.id, term.id)).map((m) => m.id));
    const seen = new Set();
    for (const mark of marks) {
      if (typeof mark?.studentId !== "string" || !members.has(mark.studentId)) {
        throw new HttpError(400, "Every mark must be for a student in this class");
      }
      if (!STATUSES.includes(mark.status)) {
        throw new HttpError(400, "Status must be one of: " + STATUSES.join(", "));
      }
      if (seen.has(mark.studentId)) throw new HttpError(400, "A student appears twice");
      seen.add(mark.studentId);
    }
 
    await req.db.attendance.saveRegister(
      date,
      marks.map((m) => ({ studentId: m.studentId, status: m.status })),
      req.user.id
    );
    res.json({ class: cls, date, students: await req.db.attendance.register(cls.id, term.id, date) });
  });
 
  return router;
}