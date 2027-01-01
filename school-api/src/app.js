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
import { feesRouter } from "./routes/fees.js";
import { accountsRouter } from "./routes/accounts.js";
import { paymentsRouter, sandboxRouter } from "./routes/payments.js";
import { createPaymentService } from "./payments/paymentService.js";
import { createSandboxProvider } from "./payments/provider.js";
import { notificationsRouter } from "./routes/notifications.js";
import { liveClassesRouter } from "./routes/liveClasses.js";
import { createNotifier } from "./notify/notifier.js";
import { createUnsubscriber } from "./notify/unsubscribe.js";
import { createJitsiLinkProvider } from "./video/provider.js";
 
// Builds the app but does NOT start listening, so tests can reuse it.
// `stores` is everything createStores() returns. There is no "current school"
// anywhere in here: each request gets its school from the person signed in.
export function createApp({
  stores,
  clientOrigin,
  sessionHours = 8,
  cookieSecure = false,
  limiter = createLoginLimiter(),
  logRequests = true,
  paymentProvider = createSandboxProvider({ secret: "dev-only-secret-change-me" }),
  // "clock" says what time it is. Tests give it a time they control.
  clock = () => new Date(),
  notifySecret = "dev-only-notify-secret-change-me",
  publicUrl = clientOrigin,
  videoProvider = createJitsiLinkProvider()
}) {
  const { schoolStore, userStore, sessionStore, paymentStore, notificationStore } = stores;
  const notifier = createNotifier({ stores, secret: notifySecret, publicUrl });
 
  // After money arrives, queue a "payment received" message. If that fails, the
  // payment still stands: it is already safely in the ledger.
  async function afterPayment({ user, schoolId, paymentId }) {
    try {
      const id = user ? user.schoolId : schoolId;
      const school = user ? user.school : await notificationStore.outbox.schoolInfo(id);
      await notifier.paymentReceived({ schoolId: id, school, paymentId, now: clock() });
    } catch (error) {
      console.error("Could not queue the payment notice:", error);
    }
  }
  const paymentService = createPaymentService({ paymentStore, provider: paymentProvider, onSucceeded: afterPayment });
  const app = express();
  app.disable("x-powered-by");
 
  if (logRequests) app.use(requestLogger);
  app.use(cors(clientOrigin));
  // "verify" keeps the exact bytes that arrived. A webhook signature is checked
  // against those raw bytes, so we must not lose them when the JSON is parsed.
  app.use(
    express.json({
      limit: "100kb",
      verify: (req, res, buffer) => {
        req.rawBody = buffer;
      }
    })
  );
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
    res.json({
      school: { name: req.user.school.name, term: term ? term.name : "", currency: req.user.school.currency }
    });
  });
  app.use("/api/me", meRouter());
  app.use("/api/students", studentsRouter({ clock }));
  app.use("/api/subjects", subjectsRouter());
  app.use("/api/terms", termsRouter());
  app.use("/api/classes", classesRouter());
  app.use("/api/announcements", announcementsRouter({ notifier, clock }));
  app.use("/api/users", usersRouter());
  app.use("/api/fees", feesRouter({ notifier, clock }));
  app.use("/api/accounts", accountsRouter({ paymentService, afterPayment }));
  app.use("/api/payments", paymentsRouter({ paymentService }));
  app.use("/api/notifications", notificationsRouter({ unsubscribe: createUnsubscriber({ stores, secret: notifySecret }), clock }));
  app.use("/api/live-classes", liveClassesRouter({ clock, video: videoProvider, notifier }));
  if (paymentProvider.name === "sandbox") {
    app.use("/api/sandbox", sandboxRouter({ provider: paymentProvider, paymentService, paymentStore }));
  }
 
  // These two MUST come last
  app.use(notFound);
  app.use(errorHandler);
 
  return app;
}