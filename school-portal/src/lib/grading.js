// grading.js - pure functions (no page code), so they work in the
// browser AND in Node. Subjects are NOT in here any more: every school
// has its own, and they come from the database.
 
export function sum(numbers) {
  return numbers.reduce((total, n) => total + n, 0);
}
 
export function getGrade(avg) {
  if (avg >= 70) return "A";
  if (avg >= 60) return "B";
  if (avg >= 50) return "C";
  if (avg >= 40) return "D";
  return "F";
}
 
export function getRemark(grade) {
  const remarks = {
    A: "Excellent",
    B: "Very good",
    C: "Good",
    D: "Fair",
    F: "Needs improvement"
  };
  return remarks[grade];
}
 
// A score is a whole number from 0 to 100
export function isValidScore(value) {
  return Number.isInteger(value) && value >= 0 && value <= 100;
}
 
// Returns "" when the name is fine, otherwise a message
export function validateName(name) {
  if (typeof name !== "string" || name.trim() === "") return "Please enter the student's name.";
  if (name.trim().length > 100) return "The name is too long (100 characters at most).";
  return "";
}
 
// Takes students like { id, name, scores: [78, null, 90] } where null means
// "not entered yet". Returns them ranked, with totals, averages and grades.
// Ranking is by AVERAGE of the scores entered, so that a student with a
// missing score is not unfairly ranked below the others.
export function buildResults(students) {
  const rows = students.map((student) => {
    const entered = student.scores.filter((score) => score !== null);
    const total = sum(entered);
    const count = entered.length;
    const average = count === 0 ? 0 : total / count;
    const grade = getGrade(average);
    return {
      ...student,
      total,
      count,
      average,
      grade,
      remark: count === 0 ? "" : getRemark(grade),
      complete: count === student.scores.length
    };
  });
 
  // Higher average first. Compared as fractions (total/count) using
  // multiplication, so there are no rounding surprises.
  const ranked = rows
    .filter((row) => row.count > 0)
    .sort((a, b) => b.total * a.count - a.total * b.count || a.name.localeCompare(b.name));
 
  const sameAverage = (a, b) => a.total * b.count === b.total * a.count;
 
  return rows
    .map((row) => ({
      ...row,
      // equal averages share a position; students with no scores have none
      position: row.count === 0 ? null : ranked.findIndex((other) => sameAverage(other, row)) + 1
    }))
    .sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity) || a.name.localeCompare(b.name));
}
 
export function classStats(results) {
  const ranked = results.filter((r) => r.count > 0);
  if (ranked.length === 0) return null;
  const averages = ranked.map((r) => r.average);
  return {
    count: results.length,
    highest: Math.max(...averages),
    lowest: Math.min(...averages),
    classAverage: sum(averages) / averages.length
  };
}