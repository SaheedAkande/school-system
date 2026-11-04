// hello-server.js - the smallest possible web server (no Express)
// Run with:  node hello-server.js

import { createServer } from "node:http";

const server = createServer((req, res) => {
  console.log(req.method, req.url);

  if (req.method === "GET"&& req.url === "/api/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok" }));
    return;
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Not found" }));
});

server.listen(3000, () => {
  console.log("Listening on http://localhost:3000");
});
