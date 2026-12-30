import { buildResults } from "../lib/grading.js";
 
// Builds a student's report card for one term from the school-locked stores.
// Positions are inside the CLASS, not the whole school.
export async function buildReport(db, { schoolName, studentId, term }) {
  const cls = await db.academics.classOfStudent(studentId, term.id);
 
  let subjects;
  let results;
  if (cls) {
    const data = await db.scores.classScores(cls.id, term.id);
    subjects = data.subjects;
    results = buildResults(data.students);
  } else {
    const data = await db.scores.studentScores(studentId, term.id);
    if (!data) return null;
    subjects = data.subjects;
    results = buildResults([data.student]);
  }
 
  const me = results.find((r) => r.id === studentId);
  if (!me) return null;
 
  const attendance = await db.attendance.summary(studentId, {
    startDate: term.startDate,
    endDate: term.endDate
  });
 
  return {
    school: schoolName,
    term: { id: term.id, name: term.name, startDate: term.startDate, endDate: term.endDate },
    class: cls ? { id: cls.id, name: cls.name } : null,
    student: { id: me.id, name: me.name },
    subjects: subjects.map((s) => ({ id: s.id, name: s.name })),
    scores: me.scores,
    total: me.total,
    average: me.average,
    grade: me.grade,
    remark: me.remark,
    complete: me.complete,
    position: me.position,
    classSize: cls ? results.length : null,
    attendance
  };
}