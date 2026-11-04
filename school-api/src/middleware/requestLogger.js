// Prints one line per request, for example:  GET /api/students 200 4ms
export function requestLogger(req, res, next) {
  const start = Date.now();
  res.on("finish", () => {
    const ms = Date.now() - start;
    console.log(req.method + "" + req.originalUrl + "" + res.statusCode + "" + ms + "ms");
  });
  next();
}
