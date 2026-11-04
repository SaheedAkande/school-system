import { HttpError } from "../utils/httpError.js";

// Runs when no route matched
export function notFound(req, res) {
  res.status(404).json({ error: "Route not found: " + req.method + "" + req.originalUrl });
}

// Express recognises an error handler by its FOUR parameters
export function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Request body is not valid JSON" });
  }
  console.error("Unexpected error:", err);
  res.status(500).json({ error: "Something went wrong on the server" });
}
