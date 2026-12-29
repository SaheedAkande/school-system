import express from "express";
import { cors } from "./middleware/cors.js";
import { requestLogger } from "./middleware/requestLogger.js";
import { attachTenant, requireAuth, requireSameOrigin, sessionLoader } from "./middleware/auth.js";
import { notFound, errorHandler } from "./middleware/errorHandler.js";
import { createLoginLimiter } from "./auth/loginLimiter.js";
import { authRouter } from "./routes/auth.js";
import { usersRouter } from "./routes/users.js";
import { meRouter } from "./routes/me.js";
import { studentsRouter } from "./routes/students.js";
 
// Builds the app but does NOT start listening, so tests can reuse it.
// There is no "current school" anywhere in here: each request gets its school
// from the person who is signed in.
export function createApp({
  schoolStore,
  studentStore,
  userStore,
  sessionStore,
  clientOrigin,
  sessionHours = 8,
  cookieSecure = false,
  limiter = createLoginLimiter(),
  logRequests = true
}) {
  const app = express();
  app.disable("x-powered-by");
 
  if (logRequests) app.use(requestLogger);
  app.use(cors(clientOrigin));
  app.use(express.json({ limit: "100kb" }));
  app.use(requireSameOrigin(clientOrigin));
  app.use(sessionLoader({ sessionStore, userStore }));
  app.use(attachTenant({ studentStore, userStore }));
 
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });
 
  app.use(
    "/api/auth",
    authRouter({ userStore, schoolStore, sessionStore, limiter, config: { sessionHours, cookieSecure } })
  );
 
  // Everything below needs a signed-in user, and only ever sees THEIR school
  app.get("/api/school", requireAuth, async (req, res) => {
    res.json({ school: await req.db.students.getSchool() });
  });
  app.use("/api/me", meRouter());
  app.use("/api/students", studentsRouter());
  app.use("/api/users", usersRouter());
 
  // These two MUST come last
  app.use(notFound);
  app.use(errorHandler);
 
  return app;
}