
import express from "express";
import { mayViewStudent, resolveTerm, termFrom } from "../auth/access.js";
import { validateName } from "../lib/grading.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { buildReport } from "../services/reportCard.js";
import { reportCardPdf } from "../pdf/documents.js";
import { sendPdf } from "../utils/pdfResponse.js";
import { HttpError } from "../utils/httpError.js";

export function studentsRouter({ clock }) {
  const router = express.Router();
  router.use(requireAuth);

  // The students this staff member may see: administrators all, teachers only
  // the students in their own classes.
  router.get("/", requireRole("admin", "teacher"), async (req, res) => {
    const term = await termFrom(req);
    let students = await req.db.students.listWithClasses(term.id);

    if (req.user.role === "teacher") {
      const mine = await req.db.academics.teacherClassIds(req.user.id);
      students = students.filter((s) => s.classId && mine.includes(s.classId));
    }

    const text = String(req.query.search ?? "").trim().toLowerCase();
    if (text) students = students.filter((s) => s.name.toLowerCase().includes(text));

    res.json({ students, term: { id: term.id, name: term.name } });
  });

  // Administrators add students, and may place them in a class straight away.
  router.post("/", requireRole("admin"), async (req, res) => {
    const { name, classId } = req.body ?? {};
    const problem = validateName(name);
    if (problem) throw new HttpError(400, problem);

    let cls = null;
    let term = null;

    if (classId !== undefined && classId !== null && classId !== "") {
      cls = typeof classId === "string" ? await req.db.academics.getClass(classId) : null;
      if (!cls) throw new HttpError(400, "That class does not exist");
      term = await resolveTerm(req, undefined);
    }

    const student = await req.db.students.create(name.trim());
    if (cls) await req.db.academics.enroll(student.id, cls.id, term.id);

    res.status(201).json({
      student: {
        id: student.id,
        name: student.name,
        classId: cls?.id ?? null,
        className: cls?.name ?? null
      }
    });
  });

  router.put("/:id", requireRole("admin"), async (req, res) => {
    const problem = validateName(req.body?.name);
    if (problem) throw new HttpError(400, problem);

    const found = await req.db.students.rename(req.params.id, req.body.name.trim());
    if (!found) throw new HttpError(404, "Student not found");

    res.json({ student: { id: req.params.id, name: req.body.name.trim() } });
  });

  router.delete("/:id", requireRole("admin"), async (req, res) => {
    const outcome = await req.db.students.remove(req.params.id);

    if (outcome === "not-found") throw new HttpError(404, "Student not found");

    if (outcome === "has-records") {
      throw new HttpError(409, "This student has fee records, so they cannot be deleted");
    }

    res.status(204).end();
  });

  // A student this person is not allowed to see looks exactly like one that
  // does not exist.
  router.get("/:id", async (req, res) => {
    const term = await termFrom(req);

    if (!(await mayViewStudent(req, req.params.id, term.id))) {
      throw new HttpError(404, "Student not found");
    }

    const student = await req.db.students.get(req.params.id);
    if (!student) throw new HttpError(404, "Student not found");

    const cls = await req.db.academics.classOfStudent(student.id, term.id);

    res.json({
      student: {
        ...student,
        classId: cls?.id ?? null,
        className: cls?.name ?? null
      }
    });
  });

  // The report card, if this person may see it. Anyone else: "not found".
  async function loadReport(req) {
    const term = await termFrom(req);

    if (!(await mayViewStudent(req, req.params.id, term.id))) {
      throw new HttpError(404, "Student not found");
    }

    const report = await buildReport(req.db, {
      schoolName: req.user.school.name,
      studentId: req.params.id,
      term
    });

    if (!report) throw new HttpError(404, "Student not found");

    return report;
  }

  router.get("/:id/report", async (req, res) => {
    res.json({ report: await loadReport(req) });
  });

  // The same report card as a PDF file, with exactly the same access rules.
  router.get("/:id/report.pdf", async (req, res) => {
    const report = await loadReport(req);
    const bytes = await reportCardPdf(report, { generatedAt: clock() });

    sendPdf(res, bytes, "report-card-" + report.student.name + ".pdf");
  });

  return router;
}
