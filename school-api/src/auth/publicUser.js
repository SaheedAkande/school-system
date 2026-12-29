// What the browser is allowed to know about a user.
// The internal school id stays on the server.
export function publicUser(user) {
  const { schoolId, ...rest } = user;
  return rest;
}