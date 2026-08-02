// personal-os/test_job_search_reader.js
const assert = require("assert");
const path = require("path");
const { readJobSearchSummary, businessDaysSince } = require("./lib/job_search_reader");

const FIXTURE = path.join(__dirname, "fixtures", "sample_tracker.csv");
const MISSING = path.join(__dirname, "fixtures", "does_not_exist.csv");
const STALE_FIXTURE = path.join(__dirname, "fixtures", "stale_sample_tracker.csv");

function testSummarizesActiveAndStatusCounts() {
  const summary = readJobSearchSummary(FIXTURE);
  assert.strictEqual(summary.available, true);
  assert.strictEqual(summary.rows.length, 4);
  assert.strictEqual(summary.byStatus.to_apply, 1);
  assert.strictEqual(summary.byStatus.submitted, 1);
  assert.strictEqual(summary.byStatus.interview, 1);
  assert.strictEqual(summary.byStatus.closed, 1);
  assert.strictEqual(summary.totalActive, 3, "closed row should not count as active");
  console.log("PASS: testSummarizesActiveAndStatusCounts");
}

function testReturnsUnavailableWhenFileMissing() {
  const summary = readJobSearchSummary(MISSING);
  assert.strictEqual(summary.available, false);
  assert.strictEqual(summary.totalActive, 0);
  console.log("PASS: testReturnsUnavailableWhenFileMissing");
}

function testFlagsOnlyStaleSubmittedRowsAtTenBusinessDays() {
  const summary = readJobSearchSummary(STALE_FIXTURE, "2026-07-20");
  const staleRow = summary.rows.find(r => r.company === "Stale Co");
  const freshRow = summary.rows.find(r => r.company === "Fresh Co");
  const notSubmittedRow = summary.rows.find(r => r.company === "Not Submitted Co");
  assert.strictEqual(staleRow.stale, true);
  assert.strictEqual(freshRow.stale, false);
  assert.strictEqual(notSubmittedRow.stale, false);
  console.log("PASS: testFlagsOnlyStaleSubmittedRowsAtTenBusinessDays");
}

function testBusinessDaysSinceSkipsWeekends() {
  // 2026-07-17 is a Friday; +3 business days lands on Wed 2026-07-22, skipping the weekend.
  assert.strictEqual(businessDaysSince("2026-07-17", "2026-07-22"), 3);
  console.log("PASS: testBusinessDaysSinceSkipsWeekends");
}

testSummarizesActiveAndStatusCounts();
testReturnsUnavailableWhenFileMissing();
testFlagsOnlyStaleSubmittedRowsAtTenBusinessDays();
testBusinessDaysSinceSkipsWeekends();
console.log("PASS: all job_search_reader tests");
