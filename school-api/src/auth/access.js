import { HttpError } from "../utils/httpError.js";
 
// The term with this id, or the school's current term when no id is given
export async function resolveTerm(req, id) {
  const term = id
    ? await req.db.academics.getTerm(String(id))
    : await req.db.academics.getCurrentTerm();
  if (!term) {
    throw id ? new HttpError(400, "Unknown term") : new HttpError(409, "This school has no current term");
  }
  return term;
}
 
// The term named in ?termId=..., or the current one
export function termFrom(req) {
  return resolveTerm(req, req.query.termId);
}
 
// A class this person may work with. Administrators: any class. Teachers: only
// the classes they are assigned to. Anything else looks exactly like a class
// that does not exist.
export async function classFor(req, classId) {
  const cls = await req.db.academics.getClass(classId);
  if (cls) {
    if (req.user.role === "admin") return cls;
    if (req.user.role === "teacher") {
      const mine = await req.db.academics.teacherClassIds(req.user.id);
      if (mine.includes(classId)) return cls;
    }
  }
  throw new HttpError(404, "Class not found");
}
 
// May this person see this student's record in this term?
//   administrators: every student
//   teachers: students in one of their classes
//   parents: their own children   students: themselves
export async function mayViewStudent(req, studentId, termId) {
  const user = req.user;
  if (user.role === "admin") return true;
  if (user.role === "parent") return user.childIds.includes(studentId);
  if (user.role === "student") return user.studentId === studentId;
  if (user.role === "teacher") {
    const cls = await req.db.academics.classOfStudent(studentId, termId);
    if (!cls) return false;
    return (await req.db.academics.teacherClassIds(user.id)).includes(cls.id);
  }
  return false;
}