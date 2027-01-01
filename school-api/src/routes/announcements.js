import express from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../utils/httpError.js";
 
const AUDIENCES = ["everyone", "staff", "parents", "students"];
 
// Which announcements each role may read
const CAN_READ = {
  admin: AUDIENCES,
  teacher: AUDIENCES,
  parent: ["everyone", "parents"],
  student: ["everyone", "students"]
};
 
export function announcementsRouter({ notifier, clock }) {
  const router = express.Router();
  router.use(requireAuth);
 
  router.get("/", async (req, res) => {
    res.json({ announcements: await req.db.announcements.list(CAN_READ[req.user.role]) });
  });
 
  router.post("/", requireRole("admin", "teacher"), async (req, res) => {
    const { title, body, audience } = req.body ?? {};
    if (typeof title !== "string" || title.trim() === "" || title.length > 120) {
      throw new HttpError(400, "Enter a title (up to 120 characters)");
    }
    if (typeof body !== "string" || body.trim() === "" || body.length > 5000) {
      throw new HttpError(400, "Enter the message (up to 5000 characters)");
    }
    if (!AUDIENCES.includes(audience)) {
      throw new HttpError(400, "Audience must be one of: " + AUDIENCES.join(", "));
    }
    if (req.body.sendEmail !== undefined && typeof req.body.sendEmail !== "boolean") {
  throw new HttpError(400, "sendEmail must be true or false");
   }
    const created = await req.db.announcements.create({
      authorId: req.user.id,
      audience,
      title: title.trim(),
      body: body.trim()
    });
    let notified = null;

if (req.body.sendEmail === true) {
  try {
    notified = await notifier.announcement({
      user: req.user,
      announcement: created,
      now: clock()
    });
  } catch (error) {
    console.error("Could not queue the announcement messages:", error);
  }
}

res.status(201).json({ announcement: created, notified });
  });
 
  // Only the author or an administrator may delete. One that this person
  // cannot even read looks like one that does not exist.
  router.delete("/:id", async (req, res) => {
    const found = await req.db.announcements.get(req.params.id);
    if (!found || !CAN_READ[req.user.role].includes(found.audience)) {
      throw new HttpError(404, "Announcement not found");
    }
    if (req.user.role !== "admin" && found.authorId !== req.user.id) {
      throw new HttpError(403, "You can only delete your own announcements");
    }
    await req.db.announcements.remove(found.id);
    res.status(204).end();
  });
 
  return router;
}