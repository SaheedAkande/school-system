export const ROLES = ["admin", "teacher", "parent", "student"];
export const STAFF_ROLES = ["admin", "teacher"];
 
export function isStaff(user) {
  return STAFF_ROLES.includes(user.role);
}
 
// Can this user open this student's record?
// Staff: any student in the school. Students: only themselves.
// Parents: only their own children. Everyone else: no.
