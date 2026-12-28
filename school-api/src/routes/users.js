import express from "express";
import { ROLES } from "../auth/permissions.js";
import { hashPassword, validatePassword } from "../auth/passwords.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { HttpError } from "../utils/httpError.js";
 
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
 
// Only the fields we expect are read. Anything extra the client sends
// (for example "isActive" or "mustChangePassword") is simply ignored.
function parseNewUser(body) {
  const { name, email, role, password, studentId } = body ?? {};
  if (typeof name !== "string" || typeof email !== "string" || typeof role !== "string" || typeof password !== "string") {
    throw new HttpError(400, "Send name, email, role and password");
  }
  if (name.trim() === "" || name.length > 100) {
    throw new HttpError(400, "Enter a name (up to 100 characters)");
  }
  if (!EMAIL.test(email.trim()) || email.length > 254) {
    throw new HttpError(400, "Enter a valid email address");
  }
  if (!ROLES.includes(role)) {
    throw new HttpError(400, "Role must be one of: " + ROLES.join(", "));
  }
  const problem = validatePassword(password);
  if (problem) {
    throw new HttpError(400, problem);
  }
  if ((role === "parent" || role === "student") && (typeof studentId !== "string" || studentId === "")) {
    throw new HttpError(400, "A " + role + " must be linked to a student (studentId)");
  }
  return {
    name: name.trim(),
    email: email.trim().toLowerCase(),
    role,
    password,
    studentId: typeof studentId === "string" && studentId !== "" ? studentId : null
  };
}
 
// Everything in this file is for administrators only
export function usersRouter({ userStore }) {
  const router = express.Router();
  router.use(requireAuth, requireRole("admin"));
 
  router.get("/", async (req, res) => {
    res.json({ users: await userStore.list() });
  });
 
  router.post("/", async (req, res) => {
    const input = parseNewUser(req.body);
 
    if (await userStore.emailExists(input.email)) {
      throw new HttpError(409, "That email is already in use");
    }
    if (input.studentId && !(await userStore.studentExists(input.studentId))) {
      throw new HttpError(400, "That student does not exist");
    }
 
    const id = await userStore.create({
      name: input.name,
      email: input.email,
      role: input.role,
      passwordHash: await hashPassword(input.password),
      mustChangePassword: true, // the admin knows this password, so the user must replace it
      studentId: input.studentId
    });
    res.status(201).json({ user: await userStore.getById(id) });
  });
 
  router.post("/:id/active", async (req, res) => {
    const { active } = req.body ?? {};
    if (typeof active !== "boolean") {
      throw new HttpError(400, "Send { \"active\": true } or { \"active\": false }");
    }
    if (req.params.id === req.user.id && active === false) {
      throw new HttpError(400, "You cannot deactivate your own account");
    }
    const found = await userStore.setActive(req.params.id, active);
    if (!found) throw new HttpError(404, "User not found");
    res.json({ user: await userStore.getById(req.params.id) });
  });
 
  router.post("/:id/children", async (req, res) => {
    const { studentId } = req.body ?? {};
    const parent = await userStore.getById(req.params.id);
    if (!parent || parent.role !== "parent") {
      throw new HttpError(404, "Parent not found");
    }
    if (typeof studentId !== "string" || !(await userStore.studentExists(studentId))) {
      throw new HttpError(400, "That student does not exist");
    }
    await userStore.addChild(parent.id, studentId);
    res.json({ user: await userStore.getById(parent.id) });
  });
 
  return router;
}