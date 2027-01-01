// The small pure rules of messaging: addresses, templates, retry timing, providers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanHeader, fitSms, formatWhen, isValidEmail, isValidPhone, unsubscribeToken, verifyUnsubscribeToken } from "../src/lib/contact.js";
import { backoffSeconds } from "../src/notify/outbox.js";
import { PermanentError, TemporaryError, createMemoryProvider } from "../src/notify/providers.js";
import * as templates from "../src/notify/templates.js";
 
test("an email address is checked for its shape, and for anything dangerous", () => {
  for (const good of ["a@b.co", "khan@myschool.test", "first.last+tag@example.org"]) assert.equal(isValidEmail(good), true, good);
  for (const bad of ["", "a", "a@b", "a b@c.de", "a@b.c d", "<a@b.co>", 'a"b@c.de', "a@b.co,c@d.ef", null, undefined, 5, "x".repeat(250) + "@b.co"]) {
    assert.equal(isValidEmail(bad), false, String(bad));
  }
});
 
test("a phone number is international: a plus sign, then 8 to 15 digits", () => {
  for (const good of ["+14155550123", "+442071838750", "+2348012345678"]) assert.equal(isValidPhone(good), true, good);
  for (const bad of ["", "0801234567", "+0123456789", "+1234567", "+1234567890123456", "+1 415 555 0123", "+1-415-555-0123", "415555", null, 14155550123]) {
    assert.equal(isValidPhone(bad), false, String(bad));
  }
});
 
test("text going into a message header is made into one line, so nobody can add headers", () => {
  assert.equal(cleanHeader("Hello\r\nBcc: attacker@evil.test"), "Hello Bcc: attacker@evil.test");
  assert.equal(cleanHeader("  spaced \t out  "), "spaced out");
  assert.equal(cleanHeader("x".repeat(500)).length, 150);
  assert.doesNotMatch(cleanHeader("a\nb\rc"), /[\r\n]/);
});
 
test("a text message is kept short", () => {
  assert.equal(fitSms("Hello   there\n\nfriend"), "Hello there friend");
  const long = fitSms("word ".repeat(200));
  assert.ok(long.length <= 300);
  assert.ok(long.endsWith("..."));
});
 
test("an unsubscribe link only works for the person and channel it was made for", () => {
  const token = unsubscribeToken("secret", "user-1", "email");
  assert.equal(verifyUnsubscribeToken("secret", "user-1", "email", token), true);
  assert.equal(verifyUnsubscribeToken("secret", "user-2", "email", token), false);   // someone else
  assert.equal(verifyUnsubscribeToken("secret", "user-1", "sms", token), false);     // another channel
  assert.equal(verifyUnsubscribeToken("other", "user-1", "email", token), false);    // another secret
  assert.equal(verifyUnsubscribeToken("secret", "user-1", "email", token + "x"), false);
  for (const bad of [undefined, null, "", 5]) assert.equal(verifyUnsubscribeToken("secret", "user-1", "email", bad), false);
});
 
test("times in messages say which time zone they are in", () => {
  assert.equal(formatWhen("2026-11-02T09:00:00.000Z"), "Mon 2 Nov 2026, 09:00 UTC");
  assert.equal(formatWhen("2026-12-25T23:30:00Z"), "Fri 25 Dec 2026, 23:30 UTC");
});
 
test("the wait before each retry doubles, and never passes an hour", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map(backoffSeconds), [30, 60, 120, 240, 480, 960, 1920, 3600, 3600]);
  assert.equal(backoffSeconds(0), 30); // never less than the first wait
  assert.equal(backoffSeconds(100), 3600);
});
 
test("every email template makes a one-line subject and a plain text body with an unsubscribe link", () => {
  const url = "https://school.example/unsubscribe?u=1";
  const mean = "Amina\r\nBcc: evil@evil.test";
  const all = [
    templates.feeReminder({ school: "My School", parentName: "Mr Khan", studentName: mean, balanceText: "$850.00", unsubscribeUrl: url }),
    templates.paymentReceived({ school: "My School", parentName: "Mr Khan", studentName: mean, amountText: "$300.00", receiptNo: 2, balanceText: "$550.00", unsubscribeUrl: url }),
    templates.announcement({ school: "My School", recipientName: "Mr Khan", title: mean, body: "Hello", unsubscribeUrl: url }),
    templates.liveClassNew({ school: "My School", recipientName: "Mr Khan", title: mean, className: "Grade 6A", whenText: "Mon 2 Nov 2026, 09:00 UTC", unsubscribeUrl: url }),
    templates.liveClassSoon({ school: "My School", recipientName: "Mr Khan", title: mean, whenText: "Mon 2 Nov 2026, 09:00 UTC", unsubscribeUrl: url })
  ];
  for (const m of all) {
    assert.doesNotMatch(m.email.subject, /[\r\n]/, "a subject must be one line");
    assert.ok(m.email.body.includes(url), "an email must say how to stop them");
    assert.ok(m.sms.length > 0 && m.sms.length <= 300);
    assert.doesNotMatch(m.sms, /[\r\n]/);
  }
  assert.match(all[0].email.body, /\$850\.00/);
  assert.match(all[1].email.subject, /receipt 2/);
});
 
test("the test provider remembers what was sent, and can be told to fail", async () => {
  const mail = createMemoryProvider("email");
  await mail.send({ id: "1", to: "a@b.co", subject: "Hi", body: "x" });
  assert.equal(mail.sent.length, 1);
 
  mail.failNext(1);
  await assert.rejects(() => mail.send({ id: "2" }), (e) => e instanceof TemporaryError && e.permanent === false);
  mail.failNext(1, { permanent: true });
  await assert.rejects(() => mail.send({ id: "3" }), (e) => e instanceof PermanentError && e.permanent === true);
  await mail.send({ id: "4" }); // and then it works again
  assert.equal(mail.sent.length, 2);
  assert.equal(mail.attempts, 4);
});