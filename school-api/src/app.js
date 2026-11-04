import express from "express";
import { cors } from "./middleware/cors.js";
import { requestLogger } from "./middleware/requestLogger.js";
import { notFound, errorHandler } from "./middleware/errorHandler.js";
import { studentsRouter } from "./routes/students.js";

// Builds the app but does NOT start listening, so tests can reuse it
export function createApp({ store, clientOrigin, logRequests = true }) {
  const app = express();
  app.disable("x-powered-by");

  if (logRequests) app.use(requestLogger);
  app.use(cors(clientOrigin));
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  app.get("/api/school", async (req, res) => {
    res.json({ school: await store.getSchool() });
  });

  app.use("/api/students", studentsRouter(store));

  // These two MUST come last
  app.use(notFound);
  app.use(errorHandler);

  return app;
}
