import express from "express";
import { classFor } from "../auth/access.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../utils/httpError.js";
 
const MINUTE = 60_000;
// The room opens a little before the start, and stays open a little after the end.
// Teachers and administrators may open it earlier, to set up.
const OPENS_EARLY = { student: 15, parent: 15, teacher: 60, admin: 60 };
const STAYS_OPEN_AFTER = 15;
 
function windowOf(live, role) {
  const start = Date.parse(live.startsAt);
  return {
    opensAt: start - OPENS_EARLY[role] * MINUTE,
    closesAt: start + (live.durationMinutes + STAYS_OPEN_AFTER) * MINUTE
  };
}
 
export function liveClassesRouter({ clock, video, notifier }) {
  const router = express.Router();
  router.use(requireAuth);
 
  // The classes whose live lessons this person may see. null means "all of them".
  async function visibleClassIds(req) {
    const { role } = req.user;
    if (role === "admin") return null;
    if (role === "teacher") return req.db.academics.teacherClassIds(req.user.id);
 
    const term = await req.db.academics.getCurrentTerm();
    if (!term) return [];
    const children = role === "parent" ? req.user.childIds : req.user.studentId ? [req.user.studentId] : [];
    const ids = new Set();
    for (const childId of children) {
      const cls = await req.db.academics.classOfStudent(childId, term.id);
      if (cls) ids.add(cls.id);
    }
    return [...ids];
  }
 
  // A live class this person may see, or "not found". The room id is never part of this.
  async function visibleLive(req) {
    const live = await req.db.liveClasses.get(req.params.id);
    if (!live) throw new HttpError(404, "Live class not found");
    const ids = await visibleClassIds(req);
    if (ids !== null && !ids.includes(live.classId)) throw new HttpError(404, "Live class not found");
    return live;
  }
 
  // What the browser is told. Notice: no room id.
  function publicView(live, role, now) {
    const w = windowOf(live, role);
    return {
      id: live.id,
      title: live.title,
      className: live.className,
      teacherName: live.teacherName,
      startsAt: live.startsAt,
      durationMinutes: live.durationMinutes,
      status: live.status,
      opensAt: new Date(w.opensAt).toISOString(),
      canJoinNow: live.status === "scheduled" && now >= w.opensAt && now <= w.closesAt
    };
  }
 
  router.get("/", async (req, res) => {
    const now = clock().getTime();
    const classIds = await visibleClassIds(req);
    // Anything that began up to six hours ago could still be running
    const found = await req.db.liveClasses.list({ classIds, since: new Date(now - 6 * 60 * MINUTE) });
    const current = found.filter((live) => now <= windowOf(live, req.user.role).closesAt);
    res.json({ liveClasses: current.map((live) => publicView(live, req.user.role, now)) });
  });
 
  router.post("/", requireRole("admin", "teacher"), async (req, res) => {
    const { classId, title, startsAt, durationMinutes } = req.body ?? {};
    if (typeof classId !== "string" || classId === "") throw new HttpError(400, "Choose a class");
    const cls = await classFor(req, classId); // a teacher: only their own classes
 
    if (typeof title !== "string" || title.trim() === "" || title.length > 100) {
      throw new HttpError(400, "Enter a title (up to 100 characters)");
    }
    const start = typeof startsAt === "string" && /^\d{4}-\d{2}-\d{2}T/.test(startsAt) ? Date.parse(startsAt) : NaN;
    if (!Number.isFinite(start)) {
      throw new HttpError(400, "startsAt must be a date and time such as 2026-11-02T09:00:00Z");
    }
    const now = clock().getTime();
    if (start < now - 5 * MINUTE) throw new HttpError(400, "A live class cannot start in the past");
    if (start > now + 365 * 24 * 60 * MINUTE) throw new HttpError(400, "That is too far in the future");
    if (!Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 240) {
      throw new HttpError(400, "The length must be a whole number of minutes from 5 to 240");
    }
 
    const live = await req.db.liveClasses.create({
      classId: cls.id,
      teacherId: req.user.id,
      title: title.trim(),
      startsAt: new Date(start),
      durationMinutes,
      roomId: video.newRoomId()
    });
 
    // Tell the class. A problem with messages must never undo the scheduling.
    try {
      await notifier.liveClassNew({ user: req.user, live, now: clock() });
    } catch (error) {
      console.error("Could not queue the live class notices:", error);
    }
    res.status(201).json({ liveClass: publicView(live, req.user.role, now) });
  });
 
  router.post("/:id/cancel", requireRole("admin", "teacher"), async (req, res) => {
    const live = await visibleLive(req);
    if (req.user.role !== "admin" && live.teacherId !== req.user.id) {
      throw new HttpError(403, "Only the teacher who scheduled it, or an administrator, can cancel it");
    }
    if (!(await req.db.liveClasses.cancel(live.id))) {
      throw new HttpError(409, "This live class was already cancelled");
    }
    res.json({ ok: true });
  });
 
  // The ONLY place a join link is handed out
  router.get("/:id/join", async (req, res) => {
    const live = await visibleLive(req);
    if (live.status === "cancelled") throw new HttpError(409, "This live class was cancelled");
 
    const now = clock().getTime();
    const w = windowOf(live, req.user.role);
    if (now < w.opensAt) {
      throw new HttpError(409, "The room has not opened yet. It opens at " + new Date(w.opensAt).toISOString());
    }
    if (now > w.closesAt) throw new HttpError(409, "This live class has ended");
 
    res.json({ url: video.joinUrl({ roomId: live.roomId, displayName: req.user.name }) });
  });
 
  return router;
}