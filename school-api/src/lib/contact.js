import { createHmac, timingSafeEqual } from "node:crypto";
 
// An email address: something@something.something, no spaces, nothing that could
// break out of an address field. (Only a real message can prove an address works.)
export function isValidEmail(text) {
  return typeof text === "string" && text.length <= 254 && /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(text);
}
 
// A phone number in international form: a plus sign, then 8 to 15 digits, not starting with 0
export function isValidPhone(text) {
  return typeof text === "string" && /^\+[1-9]\d{7,14}$/.test(text);
}
 
// Text that goes into a message HEADER (an email subject) must be ONE line.
// A newline there would let an attacker add headers of their own.
export function cleanHeader(text, max = 150) {
  return String(text).replace(/\s+/g, " ").trim().slice(0, max);
}
 
// A short text message: keep it to two normal segments
export function fitSms(text, max = 300) {
  const one = String(text).replace(/\s+/g, " ").trim();
  return one.length <= max ? one : one.slice(0, max - 3) + "...";
}
 
// The link in every email that says "stop sending me these". The token is a
// signature, so nobody can unsubscribe somebody else by guessing.
export function unsubscribeToken(secret, userId, channel) {
  return createHmac("sha256", secret).update("unsubscribe:" + userId + ":" + channel).digest("base64url");
}
 
export function verifyUnsubscribeToken(secret, userId, channel, token) {
  if (typeof token !== "string" || typeof userId !== "string" || typeof channel !== "string") return false;
  const expected = Buffer.from(unsubscribeToken(secret, userId, channel));
  const given = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
 
// "Mon 2 Nov 2026, 09:00 UTC": the same wording for everyone, and honest about the zone
export function formatWhen(iso) {
  const d = new Date(iso);
  const day = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  return day.replace(",", "") + ", " + time + " UTC";
}