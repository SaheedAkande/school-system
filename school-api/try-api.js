// try-api.js - tries the endpoints one by one.
// Start the API first (npm run dev), then in a SECOND terminal run:
//   node try-api.js

const base = "http://localhost:3001";

async function show(label, response) {
  console.log(label.padEnd(14), response.status, await response.text());
}

function json(method, body) {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  };
}

await show("health", await fetch(base + "/api/health"));
await show("one student", await fetch(base + "/api/students/s3"));
await show("search", await fetch(base + "/api/students?search=mei"));

const created = await fetch(
  base + "/api/students",
  json("POST", { name: "Ada Lovelace", scores: [90, 85, 95, 88, 92] })
);
const { student } = await created.json();
console.log("created".padEnd(14), created.status, "position", student.position);

await show("bad POST", await fetch(base + "/api/students", json("POST", { name: "Ada", scores: [1, 2] })));
await show("delete", await fetch(base + "/api/students/" + student.id, { method: "DELETE" }));
await show("delete again", await fetch(base + "/api/students/" + student.id, { method: "DELETE" }));
await show("unknown route", await fetch(base + "/api/nothing"));
