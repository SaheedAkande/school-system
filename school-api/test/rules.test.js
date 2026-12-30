// The pure rules: grading, ranking and dates. No database, no web server.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildResults, classStats, getGrade, getRemark, isValidScore, sum, validateName } from "../src/lib/grading.js";
import { isFutureDate, isValidDate, todayText } from "../src/lib/dates.js";
 
const pupil = (id, name, scores) => ({ id, name, scores });
 
test("grades and remarks follow the grading scale", () => {
  const cases = [[100, "A"], [70, "A"], [69.9, "B"], [60, "B"], [50, "C"], [40, "D"], [39.9, "F"], [0, "F"]];
  for (const [average, grade] of cases) assert.equal(getGrade(average), grade, String(average));
  assert.equal(getRemark("A"), "Excellent");
  assert.equal(getRemark("F"), "Needs improvement");
});
 
test("a score is a whole number from 0 to 100", () => {
  for (const good of [0, 1, 50, 100]) assert.equal(isValidScore(good), true, String(good));
  for (const bad of [-1, 101, 3.5, NaN, Infinity, "90", null, undefined, true, [90]]) {
    assert.equal(isValidScore(bad), false, String(bad));
  }
});
 
test("names are checked", () => {
  assert.equal(validateName("Ada Lovelace"), "");
  for (const bad of ["", "   ", 5, null, undefined, "x".repeat(101)]) {
    assert.notEqual(validateName(bad), "", String(bad));
  }
});
 
test("results are ranked by average, with totals, grades and remarks", () => {
  const r = buildResults([pupil("a", "Ann", [60, 70]), pupil("b", "Bob", [90, 80]), pupil("c", "Cy", [40, 50])]);
  assert.deepEqual(r.map((x) => [x.name, x.position, x.total, x.average, x.grade]), [
    ["Bob", 1, 170, 85, "A"], ["Ann", 2, 130, 65, "B"], ["Cy", 3, 90, 45, "D"]
  ]);
  assert.equal(r[0].remark, "Excellent");
  assert.equal(r[0].complete, true);
});
 
test("equal averages share a position, and the next position is skipped", () => {
  const r = buildResults([pupil("a", "Ann", [80, 70]), pupil("b", "Bob", [75, 75]), pupil("c", "Cy", [60, 60])]);
  assert.deepEqual(r.map((x) => [x.name, x.position]), [["Ann", 1], ["Bob", 1], ["Cy", 3]]);
});
 
test("a missing score is not counted as zero, and does not unfairly lower the rank", () => {
  const r = buildResults([pupil("a", "Ann", [80, 80]), pupil("b", "Bob", [90, null])]);
  const bob = r.find((x) => x.name === "Bob");
  assert.equal(bob.total, 90);
  assert.equal(bob.average, 90);
  assert.equal(bob.complete, false);
  assert.equal(bob.position, 1); // 90 average beats Ann's 80
});
 
test("averages are compared exactly, so thirds do not cause false differences", () => {
  // 2/3 and 4/6 are the same average
  const r = buildResults([pupil("a", "Ann", [1, 1, 0]), pupil("b", "Bob", [2, 2, 0, 0, 0, 0])]);
  assert.deepEqual(r.map((x) => x.position), [1, 1]);
});
 
test("a pupil with no scores has no position and comes last", () => {
  const r = buildResults([pupil("a", "Ann", [null, null]), pupil("b", "Bob", [50, 60])]);
  assert.deepEqual(r.map((x) => [x.name, x.position]), [["Bob", 1], ["Ann", null]]);
  assert.equal(r[1].remark, "");
  assert.equal(r[1].average, 0);
});
 
test("buildResults does not change what it is given, and handles an empty class", () => {
  const input = [pupil("a", "Ann", [10, 20])];
  buildResults(input);
  assert.deepEqual(input[0], pupil("a", "Ann", [10, 20]));
  assert.deepEqual(buildResults([]), []);
});
 
test("class statistics use averages and ignore pupils with no scores", () => {
  const r = buildResults([pupil("a", "Ann", [80, 80]), pupil("b", "Bob", [60, 60]), pupil("c", "Cy", [null, null])]);
  assert.deepEqual(classStats(r), { count: 3, highest: 80, lowest: 60, classAverage: 70 });
  assert.equal(classStats([]), null);
  assert.equal(classStats(buildResults([pupil("c", "Cy", [null])])), null);
  assert.equal(sum([1, 2, 3]), 6);
});
 
test("dates must be real calendar dates written year-month-day", () => {
  for (const good of ["2026-02-28", "2028-02-29", "2026-12-31"]) assert.equal(isValidDate(good), true, good);
  for (const bad of ["2026-02-29", "2026-02-31", "2026-13-01", "2026-1-1", "10/02/2026", "", null, 20260210, "2026-02-10T00:00:00Z"]) {
    assert.equal(isValidDate(bad), false, String(bad));
  }
});
 
test("a register cannot be taken for the future, but today and the past are fine", () => {
  assert.equal(isValidDate(todayText()), true);
  assert.equal(isFutureDate(todayText()), false);
  assert.equal(isFutureDate("2000-01-01"), false);
  assert.equal(isFutureDate("2999-01-01"), true);
  const dayAfterTomorrow = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  assert.equal(isFutureDate(dayAfterTomorrow), true);
});