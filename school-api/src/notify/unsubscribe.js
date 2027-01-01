import { verifyUnsubscribeToken } from "../lib/contact.js";
 
// "Stop sending me these", from the link in an email. Nobody is signed in, so the
// signed token is the only proof. The school is read FROM the person the token
// names, never from anything the request says.
// (It lives here, not in a route file, because it must handle a school id,
// and routes never do.)
export function createUnsubscriber({ stores, secret }) {
  return async function unsubscribe({ userId, channel, token }) {
    if (!["email", "sms"].includes(channel)) return false;
    if (!verifyUnsubscribeToken(secret, userId, channel, token)) return false;
    const user = await stores.userStore.getByIdUnscoped(userId);
    if (!user) return false;
    await stores.notificationStore.forSchool(user.schoolId).setPref(userId, channel, false);
    return true;
  };
}