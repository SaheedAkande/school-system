// One place for every call to our API.
 
export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
 
export async function request(url, options) {
  // "same-origin" sends the session cookie along with every request
  const response = await fetch(url, { credentials: "same-origin", ...options });
  if (response.status === 204) return null;
 
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    // The session ended (it expired, or an admin signed us out): tell the app
    if (response.status === 401 && !url.startsWith("/api/auth/login")) {
      window.dispatchEvent(new Event("session-expired"));
    }
    throw new ApiError(
      data.error || "Request failed (status " + response.status + ")",
      response.status,
      data.code
    );
  }
  return data;
}
 
// extraHeaders is for things like { "Idempotency-Key": "..." }
export function sendJson(method, body, extraHeaders = {}) {
  return {
    method,
    headers: { "Content-Type": "application/json", ...extraHeaders },
    body: JSON.stringify(body)
  };
}