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
import { subjectsRouter } from "./routes/subjects.js";
import { termsRouter } from "./routes/terms.js";
import { classesRouter } from "./routes/classes.js";
import { announcementsRouter } from "./routes/announcements.js";
 
// Builds the app but does NOT start listening, so tests can reuse it.
// `stores` is everything createStores() returns. There is no "current school"
// anywhere in here: each request gets its school from the person signed in.
export function createApp({
  stores,
  clientOrigin,
  sessionHours = 8,
  cookieSecure = false,
  limiter = createLoginLimiter(),
  logRequests = true
}) {
  const { schoolStore, userStore, sessionStore } = stores;
  const app = express();
  app.disable("x-powered-by");
 
  if (logRequests) app.use(requestLogger);
  app.use(cors(clientOrigin));
  app.use(express.json({ limit: "100kb" }));
  app.use(requireSameOrigin(clientOrigin));
  app.use(sessionLoader({ sessionStore, userStore }));
  app.use(attachTenant(stores));
 
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });
 
  app.use(
    "/api/auth",
    authRouter({ userStore, schoolStore, sessionStore, limiter, config: { sessionHours, cookieSecure } })
  );
 
  // Everything below needs a signed-in user, and only ever sees THEIR school
  app.get("/api/school", requireAuth, async (req, res) => {
    const term = await req.db.academics.getCurrentTerm();
    res.json({ school: { name: req.user.school.name, term: term ? term.name : "" } });
  });
  app.use("/api/me", meRouter());
  app.use("/api/students", studentsRouter());
  app.use("/api/subjects", subjectsRouter());
  app.use("/api/terms", termsRouter());
  app.use("/api/classes", classesRouter());
  app.use("/api/announcements", announcementsRouter());
  app.use("/api/users", usersRouter());
 
  // These two MUST come last
  app.use(notFound);
  app.use(errorHandler);
 
  return app;
}