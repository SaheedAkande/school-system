// Prints one line per request, for example:  GET /api/students 200 4ms [hilltop]
export function requestLogger(req, res, next) {
  const start = Date.now();
  res.on("finish", () => {
    const ms = Date.now() - start;
    const school = req.user ? " [" + req.user.school.slug + "]" : "";
    console.log(req.method + " " + req.originalUrl + " " + res.statusCode + " " + ms + "ms" + school);
  });
  next();
}