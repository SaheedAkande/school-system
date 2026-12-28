// try-auth.js - signs in as different people and shows what the server allows.
// 1. Start the API (npm run dev) and create the demo accounts (npm run seed:demo)
// 2. In a SECOND terminal run:   node try-auth.js
 
const base = "http://localhost:3001";
 
async function call(label, path, { method = "GET", body, cookie } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await response.text();
  console.log(label.padEnd(30), response.status, text.slice(0, 64));
  return response;
}
 
// Signs in, and returns the cookie to send on later requests
async function signIn(email, password) {
  const response = await call("sign in: " + email, "/api/auth/login", {
    method: "POST",
    body: { email, password }
  });
  if (response.status !== 200) return null;
  return response.headers.getSetCookie()[0].split(";")[0]; // like "sid=abc..."
}
 
console.log("--- nobody signed in");
await call("the class", "/api/students");
 
console.log("--- a parent");
const parent = await signIn("khan@myschool.test", "ChangeMe-Parent-1");
await call("my students", "/api/me/students", { cookie: parent });
await call("the whole class", "/api/students", { cookie: parent });
await call("own child (s1)", "/api/students/s1", { cookie: parent });
await call("someone else's child (s2)", "/api/students/s2", { cookie: parent });
 
console.log("--- a teacher");
const teacher = await signIn("ada@myschool.test", "ChangeMe-Teacher-1");
await call("the whole class", "/api/students", { cookie: teacher });
await call("delete a student", "/api/students/s8", { method: "DELETE", cookie: teacher });
await call("list users", "/api/users", { cookie: teacher });
 
console.log("--- an administrator");
const admin = await signIn("admin@myschool.test", "ChangeMe-Admin-1");
await call("list users", "/api/users", { cookie: admin });
await call("log out", "/api/auth/logout", { method: "POST", cookie: admin });
await call("after logging out", "/api/auth/me", { cookie: admin });