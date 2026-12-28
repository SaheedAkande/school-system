export const COOKIE_NAME = "sid";
 
// Turns the "Cookie: a=1; b=2" header into { a: "1", b: "2" }
export function parseCookies(header) {
  const cookies = {};
  for (const part of String(header ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    const name = part.slice(0, index).trim();
    const raw = part.slice(index + 1).trim();
    if (!name) continue;
    try {
      cookies[name] = decodeURIComponent(raw);
    } catch {
      cookies[name] = raw;
    }
  }
  return cookies;
}
 
// HttpOnly: JavaScript in the page can never read this cookie
// SameSite=Lax: the browser does not send it on cross-site POST requests
// Secure: only sent over HTTPS (turned on in production)
export function sessionCookie(token, { maxAgeSeconds, secure }) {
  const parts = [COOKIE_NAME + "=" + token, "HttpOnly", "SameSite=Lax", "Path=/", "Max-Age=" + maxAgeSeconds];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}
 
export function clearedCookie(secure) {
  const parts = [COOKIE_NAME + "=", "HttpOnly", "SameSite=Lax", "Path=/", "Max-Age=0"];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}