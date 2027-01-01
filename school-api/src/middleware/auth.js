import { COOKIE_NAME, parseCookies } from "../auth/cookies.js";
import { hashToken } from "../auth/tokens.js";
import { HttpError } from "../utils/httpError.js";
 
// Runs on EVERY request. If the cookie holds a valid session, it puts the
// signed-in user on req.user (including WHICH SCHOOL they belong to).
// Otherwise req.user is null. It never rejects anyone itself.
export function sessionLoader({ sessionStore, userStore }) {
  return async function loadSession(req, res, next) {
    req.user = null;
    req.sessionHash = null;
 
    const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
    if (token) {
      const tokenHash = hashToken(token);
      const userId = await sessionStore.findUserId(tokenHash);
      if (userId) {
        const user = await userStore.getByIdUnscoped(userId);
        if (user && user.isActive) {
          req.user = user;
          req.sessionHash = tokenHash;
        }
      }
    }
    next();
  };
}
 
// Gives every signed-in request its own data access, LOCKED to the person's
// school. After this, routes use req.db.students and req.db.users and never
// handle a school id themselves. They cannot forget to filter by school.
export function attachTenant(stores) {
  return function tenant(req, res, next) {
    if (req.user) {
      const id = req.user.schoolId;
      req.db = {
        students: stores.studentStore.forSchool(id),
        users: stores.userStore.forSchool(id),
        academics: stores.academicStore.forSchool(id),
        scores: stores.scoreStore.forSchool(id),
        attendance: stores.attendanceStore.forSchool(id),
        announcements: stores.announcementStore.forSchool(id),
        ledger: stores.ledgerStore.forSchool(id),
        payments: stores.paymentStore.forSchool(id),
        notifications: stores.notificationStore.forSchool(id),
        liveClasses: stores.liveClassStore.forSchool(id)
      };
    }
    next();
  };
}
 
// For routes that only need "someone is signed in" (me, logout, change password)
export function requireSession(req, res, next) {
  if (!req.user) {
    throw new HttpError(401, "Please sign in");
  }
  next();
}
 
// For almost every other route: signed in, AND not stuck on a forced password change
export function requireAuth(req, res, next) {
  if (!req.user) {
    throw new HttpError(401, "Please sign in");
  }
  if (req.user.mustChangePassword) {
    const error = new HttpError(403, "You must change your password first");
    error.code = "PASSWORD_CHANGE_REQUIRED";
    throw error;
  }
  next();
}
 
// Use AFTER requireAuth:  router.get("/", requireAuth, requireRole("admin"), ...)
export function requireRole(...roles) {
  return function checkRole(req, res, next) {
    if (!roles.includes(req.user.role)) {
      throw new HttpError(403, "You do not have permission to do that");
    }
    next();
  };
}
 
// Blocks cross-site attempts to change data using the visitor's cookie (CSRF)
export function requireSameOrigin(allowedOrigin) {
  return function checkOrigin(req, res, next) {
    const safeMethod = ["GET", "HEAD", "OPTIONS"].includes(req.method);
    if (!safeMethod) {
      const origin = req.headers.origin;
      const fetchSite = req.headers["sec-fetch-site"];
      const crossSite = origin
        ? origin !== allowedOrigin
        : fetchSite !== undefined && !["same-origin", "none"].includes(fetchSite);
      if (crossSite) {
        throw new HttpError(403, "Cross-site request blocked");
      }
    }
    next();
  };
}