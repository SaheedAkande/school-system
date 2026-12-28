// Lets the browser app (running at another address) call this API.
// Only the one origin we trust is allowed, and it may send cookies.
export function cors(allowedOrigin) {
  return function corsMiddleware(req, res, next) {
    const origin = req.headers.origin;
 
    if (origin && origin === allowedOrigin) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    }
 
    // Browsers send an OPTIONS "preflight" question before some requests
    if (req.method === "OPTIONS") {
      return res.status(204).end();
    }
    next();
  };
}