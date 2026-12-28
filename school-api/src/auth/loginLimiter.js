// Slows down password guessing. Remembers failed logins in memory.
// Limits: it is forgotten when the server restarts, and it does not work
// across several servers. A shared store such as Redis fixes that later.
export function createLoginLimiter({ maxFailures = 5, windowMs = 15 * 60 * 1000 } = {}) {
  const attempts = new Map(); // "email|ip" -> { failures, firstFailureAt }
 
  const keyFor = (email, ip) => String(email).trim().toLowerCase() + "|" + ip;
 
  return {
    // Returns 0 if the attempt is allowed, otherwise how many seconds to wait
    check(email, ip) {
      const key = keyFor(email, ip);
      const entry = attempts.get(key);
      if (!entry) return 0;
 
      const elapsed = Date.now() - entry.firstFailureAt;
      if (elapsed >= windowMs) {
        attempts.delete(key);
        return 0;
      }
      return entry.failures >= maxFailures ? Math.ceil((windowMs - elapsed) / 1000) : 0;
    },
 
    recordFailure(email, ip) {
      const key = keyFor(email, ip);
      const entry = attempts.get(key);
      if (!entry || Date.now() - entry.firstFailureAt >= windowMs) {
        attempts.set(key, { failures: 1, firstFailureAt: Date.now() });
      } else {
        entry.failures += 1;
      }
    },
 
    reset(email, ip) {
      attempts.delete(keyFor(email, ip));
    }
  };
}