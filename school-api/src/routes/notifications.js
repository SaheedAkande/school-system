import express from "express";
import { isValidPhone } from "../lib/contact.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../utils/httpError.js";
 
export function notificationsRouter({ unsubscribe, clock }) {
  const router = express.Router();
 
  // ---------- "stop sending me these" ----------
  // Open to the world (people click it from their email, signed out), so the
  // signed token in the link is the only proof. Always the same answer for any
  // valid link, even if they had already unsubscribed.
  router.post("/unsubscribe", async (req, res) => {
    const { userId, channel, token } = req.body ?? {};
    if (!(await unsubscribe({ userId, channel, token }))) {
      throw new HttpError(400, "This link is not valid");
    }
    res.json({ ok: true });
  });
 
  // ---------- everything below needs a signed-in person ----------
  router.use(requireAuth);
 
  // My own contact details and choices
  router.get("/me", async (req, res) => {
    const contact = await req.db.notifications.contactOf(req.user.id);
    const prefs = await req.db.notifications.prefsOf(req.user.id);
    res.json({
      email: { address: contact.email, enabled: prefs.email },
      sms: { phone: contact.phone, enabled: prefs.sms && Boolean(contact.phone) }
    });
  });
 
  router.put("/me", async (req, res) => {
    const { phone, emailEnabled, smsEnabled } = req.body ?? {};
    const optionalBool = (v) => v === undefined || typeof v === "boolean";
    if (!optionalBool(emailEnabled) || !optionalBool(smsEnabled)) {
      throw new HttpError(400, "emailEnabled and smsEnabled must be true or false");
    }
    if (phone !== undefined && phone !== null && !isValidPhone(phone)) {
      throw new HttpError(400, "A phone number looks like +14155550123: a plus sign, the country code, then the number");
    }
 
    const n = req.db.notifications;
    const current = await n.contactOf(req.user.id);
    const newPhone = phone === undefined ? current.phone : phone;
    // Text messages need a number, and a person's clear yes
    if (smsEnabled === true && !newPhone) {
      throw new HttpError(400, "Add a phone number before turning on text messages");
    }
 
    if (phone !== undefined) await n.setPhone(req.user.id, phone);
    if (phone === null) await n.setPref(req.user.id, "sms", false); // no number, no texts
    if (emailEnabled !== undefined) await n.setPref(req.user.id, "email", emailEnabled);
    if (smsEnabled !== undefined) await n.setPref(req.user.id, "sms", smsEnabled);
 
    const contact = await n.contactOf(req.user.id);
    const prefs = await n.prefsOf(req.user.id);
    res.json({
      email: { address: contact.email, enabled: prefs.email },
      sms: { phone: contact.phone, enabled: prefs.sms && Boolean(contact.phone) }
    });
  });
 
  // ---------- the administrator's view of the outbox ----------
  router.get("/", requireRole("admin"), async (req, res) => {
    const status = req.query.status;
    if (status !== undefined && !["queued", "sending", "sent", "failed"].includes(status)) {
      throw new HttpError(400, "Status must be queued, sending, sent or failed");
    }
    res.json({
      counts: await req.db.notifications.counts(),
      notifications: await req.db.notifications.list({ status, limit: 100 })
    });
  });
 
  router.post("/:id/retry", requireRole("admin"), async (req, res) => {
    const outcome = await req.db.notifications.retry(req.params.id, clock());
    if (outcome === "not-found") throw new HttpError(404, "Message not found");
    if (outcome === "not-failed") throw new HttpError(409, "Only a failed message can be retried");
    res.json({ ok: true });
  });
 
  return router;
}