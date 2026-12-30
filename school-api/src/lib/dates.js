// Dates travel as plain text like "2026-10-14" (year-month-day).
 
// Is this really a calendar date? ("2026-02-31" is not.)
export function isValidDate(text) {
  if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(text + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}
 
export function todayText() {
  return new Date().toISOString().slice(0, 10);
}
 
// Registers cannot be filled in for the future. We allow one day of
// slack, because the server's "today" is in UTC and a school may be a few
// hours ahead. (A school time zone setting would remove the slack.)
export function isFutureDate(text) {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return text > tomorrow;
}