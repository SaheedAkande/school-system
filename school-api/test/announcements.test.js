// News and notices: who can write them, and who can read which
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startTestApp } from "../support/testApp.js";
 
let app;
let p;
 
before(async () => {
  app = await startTestApp();
});
 
after(async () => {
  await app.stop();
});
 
beforeEach(async () => {
  await app.reset();
  p = await app.demoPeople();
});
 
const post = (cookie, audience, title = "Title " + audience, body = "Message for " + audience) =>
  app.as(cookie, "POST", "/api/announcements", { title, body, audience });
const titles = async (cookie) =>
  (await app.as(cookie, "GET", "/api/announcements")).body.announcements.map((a) => a.title);
 
test("the welcome notice from the seed is visible to everyone", async () => {
  for (const cookie of [p.admin, p.ada, p.parent, p.student]) {
    assert.deepEqual(await titles(cookie), ["Welcome to the new term"]);
  }
});
 
test("each role reads only the audiences meant for them", async () => {
  for (const audience of ["staff", "parents", "students"]) {
    assert.equal((await post(p.admin, audience)).status, 201);
  }
  assert.deepEqual((await titles(p.parent)).sort(), ["Title parents", "Welcome to the new term"]);
  assert.deepEqual((await titles(p.student)).sort(), ["Title students", "Welcome to the new term"]);
  assert.equal((await titles(p.ada)).length, 4);   // teachers read everything
  assert.equal((await titles(p.admin)).length, 4);
});
 
test("administrators and teachers may post. Parents and students may not", async () => {
  assert.equal((await post(p.admin, "everyone")).status, 201);
  assert.equal((await post(p.ada, "parents")).status, 201);
  assert.equal((await post(p.parent, "everyone")).status, 403);
  assert.equal((await post(p.student, "students")).status, 403);
});
 
test("a notice is checked, and the newest comes first", async () => {
  const bad = [
    { title: "", body: "x", audience: "everyone" },
    { title: "x".repeat(121), body: "x", audience: "everyone" },
    { title: "Ok", body: "", audience: "everyone" },
    { title: "Ok", body: "x".repeat(5001), audience: "everyone" },
    { title: "Ok", body: "x", audience: "the-whole-world" },
    { title: 5, body: "x", audience: "everyone" },
    {}
  ];
  for (const body of bad) {
    assert.equal((await app.as(p.admin, "POST", "/api/announcements", body)).status, 400, JSON.stringify(body));
  }
  await post(p.admin, "everyone", "Older");
  await new Promise((resolve) => setTimeout(resolve, 15));
  await post(p.admin, "everyone", "Newer");
  assert.deepEqual((await titles(p.parent)).slice(0, 2), ["Newer", "Older"]);
});
 
test("text is kept exactly as written. It is the screen's job to display it safely", async () => {
  const body = "<script>alert('hi')</script> & <b>bold</b>";
  const res = await post(p.admin, "everyone", "Tags", body);
  assert.equal(res.body.announcement.body, body);
  assert.equal(res.body.announcement.authorName, "Grace Admin");
});
 
test("who may delete a notice: its author, or an administrator", async () => {
  const mine = await post(p.ada, "everyone", "Ada's notice");
  const adminsOwn = await post(p.admin, "everyone", "Admin's notice");
 
  assert.equal((await app.as(p.parent, "DELETE", "/api/announcements/" + mine.body.announcement.id)).status, 403);
  assert.equal((await app.as(p.ada, "DELETE", "/api/announcements/" + adminsOwn.body.announcement.id)).status, 403);
  assert.equal((await app.as(p.ada, "DELETE", "/api/announcements/" + mine.body.announcement.id)).status, 204);
  assert.equal((await app.as(p.admin, "DELETE", "/api/announcements/" + adminsOwn.body.announcement.id)).status, 204);
  assert.equal((await app.as(p.admin, "DELETE", "/api/announcements/" + adminsOwn.body.announcement.id)).status, 404);
});
 
test("a notice you cannot read looks like one that does not exist", async () => {
  const staffOnly = await post(p.admin, "staff", "Staff meeting");
  const ghost = await app.as(p.parent, "DELETE", "/api/announcements/no-such-notice");
  const hidden = await app.as(p.parent, "DELETE", "/api/announcements/" + staffOnly.body.announcement.id);
  assert.equal(hidden.status, 404);
  assert.deepEqual(hidden.body, ghost.body);
});