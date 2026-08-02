// personal-os/test_weekly_retro_store.js
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  readWeeklyRetro, writeWeeklyRetro,
  weekWindowEndingOn, isInWeek,
  aggregateApplications, aggregateChoreStreaks, aggregateNetworkingReminders, aggregateJobDiscovery,
} = require("./lib/weekly_retro_store");

const TMP = path.join(os.tmpdir(), `weekly_retro_store_test_${Date.now()}.json`);

// ---------------------------------------------------------------------------
// Store: read/write, available:false degrade pattern (mirrors morning_brief_store.js)
// ---------------------------------------------------------------------------

function samplePayload(overrides = {}) {
  return {
    compiledAt: "2026-07-26T18:00:00-07:00",
    weekOf: "2026-07-20",
    weekEndDate: "2026-07-26",
    summary: "Quiet week: 2 applications submitted, no responses yet, one chore streak broke.",
    applications: { submittedThisWeek: 2, responsesThisWeek: 0, byStatus: { submitted: 2 } },
    chores: { maintained: [{ name: "Take out trash", date: "2026-07-25" }], broken: [] },
    networking: { cameDue: 1, actedOn: 0 },
    jobDiscovery: { total: 3, byCategory: { gtm: 2, apm: 1 } },
    ...overrides,
  };
}

function testReadReturnsUnavailableWhenMissing() {
  if (fs.existsSync(TMP)) fs.unlinkSync(TMP);
  const data = readWeeklyRetro(TMP);
  assert.strictEqual(data.available, false);
  console.log("PASS: testReadReturnsUnavailableWhenMissing");
}

function testReadReturnsUnavailableOnCorruptJson() {
  fs.writeFileSync(TMP, "{not valid json");
  const data = readWeeklyRetro(TMP);
  assert.strictEqual(data.available, false);
  console.log("PASS: testReadReturnsUnavailableOnCorruptJson");
}

function testWriteThenReadRoundTrip() {
  const payload = samplePayload();
  writeWeeklyRetro(TMP, payload);
  const reread = readWeeklyRetro(TMP);
  assert.strictEqual(reread.available, true);
  assert.strictEqual(reread.weekEndDate, "2026-07-26");
  assert.strictEqual(reread.applications.submittedThisWeek, 2);
  assert.strictEqual(reread.jobDiscovery.byCategory.gtm, 2);
  console.log("PASS: testWriteThenReadRoundTrip");
}

function testWriteThrowsOnEmptySummary() {
  assert.throws(() => writeWeeklyRetro(TMP, samplePayload({ summary: "" })), /summary must be a non-empty string/);
  console.log("PASS: testWriteThrowsOnEmptySummary");
}

function testWriteThrowsOnInvalidApplications() {
  assert.throws(
    () => writeWeeklyRetro(TMP, samplePayload({ applications: { submittedThisWeek: "two", responsesThisWeek: 0, byStatus: {} } })),
    /applications\.submittedThisWeek must be a number/,
  );
  console.log("PASS: testWriteThrowsOnInvalidApplications");
}

function testWriteThrowsOnInvalidChores() {
  assert.throws(
    () => writeWeeklyRetro(TMP, samplePayload({ chores: { maintained: "nope", broken: [] } })),
    /chores\.maintained must be an array/,
  );
  console.log("PASS: testWriteThrowsOnInvalidChores");
}

function testWriteThrowsOnInvalidNetworking() {
  assert.throws(
    () => writeWeeklyRetro(TMP, samplePayload({ networking: { cameDue: "one", actedOn: 0 } })),
    /networking\.cameDue must be a number/,
  );
  console.log("PASS: testWriteThrowsOnInvalidNetworking");
}

// ---------------------------------------------------------------------------
// Week window helpers
// ---------------------------------------------------------------------------

function testWeekWindowEndingOnComputesTrailingSevenDays() {
  const { weekStart, weekEnd } = weekWindowEndingOn("2026-07-26");
  assert.strictEqual(weekEnd, "2026-07-26");
  assert.strictEqual(weekStart, "2026-07-20");
  console.log("PASS: testWeekWindowEndingOnComputesTrailingSevenDays");
}

function testIsInWeekBoundaries() {
  assert.strictEqual(isInWeek("2026-07-20", "2026-07-20", "2026-07-26"), true);
  assert.strictEqual(isInWeek("2026-07-26", "2026-07-20", "2026-07-26"), true);
  assert.strictEqual(isInWeek("2026-07-19", "2026-07-20", "2026-07-26"), false);
  assert.strictEqual(isInWeek("2026-07-27", "2026-07-20", "2026-07-26"), false);
  assert.strictEqual(isInWeek("", "2026-07-20", "2026-07-26"), false);
  assert.strictEqual(isInWeek(null, "2026-07-20", "2026-07-26"), false);
  console.log("PASS: testIsInWeekBoundaries");
}

// ---------------------------------------------------------------------------
// Applications aggregation
// ---------------------------------------------------------------------------

function testAggregateApplicationsCountsSubmittedThisWeek() {
  const rows = [
    { status: "submitted", date_applied: "2026-07-21" },
    { status: "submitted", date_applied: "2026-07-10" }, // outside window
    { status: "to_apply", date_applied: "" },
  ];
  const result = aggregateApplications(rows, "2026-07-20", "2026-07-26", {});
  assert.strictEqual(result.submittedThisWeek, 1);
  console.log("PASS: testAggregateApplicationsCountsSubmittedThisWeek");
}

function testAggregateApplicationsComputesResponsesAsDeltaFromPreviousSnapshot() {
  const rows = [
    { status: "interview", date_applied: "2026-06-01" },
    { status: "interview", date_applied: "2026-06-02" },
    { status: "rejection", date_applied: "2026-06-03" },
    { status: "submitted", date_applied: "2026-07-21" },
  ];
  const previousByStatus = { interview: 1, rejection: 0 };
  const result = aggregateApplications(rows, "2026-07-20", "2026-07-26", previousByStatus);
  // interview went 1 -> 2 (+1), rejection went 0 -> 1 (+1), offer untouched (0 -> 0)
  assert.strictEqual(result.responsesThisWeek, 2);
  assert.strictEqual(result.byStatus.interview, 2);
  assert.strictEqual(result.byStatus.rejection, 1);
  console.log("PASS: testAggregateApplicationsComputesResponsesAsDeltaFromPreviousSnapshot");
}

function testAggregateApplicationsNeverCountsNegativeDelta() {
  const rows = [{ status: "interview", date_applied: "2026-06-01" }];
  const previousByStatus = { interview: 5 }; // fewer now than before -- must not go negative
  const result = aggregateApplications(rows, "2026-07-20", "2026-07-26", previousByStatus);
  assert.strictEqual(result.responsesThisWeek, 0);
  console.log("PASS: testAggregateApplicationsNeverCountsNegativeDelta");
}

// ---------------------------------------------------------------------------
// Chore streak trend aggregation
// ---------------------------------------------------------------------------

function testAggregateChoreStreaksDetectsMaintainedAndBroken() {
  const chores = [
    {
      name: "Take out trash", intervalDays: 7,
      completionHistory: ["2026-07-01", "2026-07-08", "2026-07-22"], // last gap = 14 days >= 7 -> broken
    },
    {
      name: "Laundry", intervalDays: 21,
      completionHistory: ["2026-07-01", "2026-07-20"], // gap = 19 days < 21 -> maintained
    },
  ];
  const result = aggregateChoreStreaks(chores, "2026-07-20", "2026-07-26");
  assert.strictEqual(result.broken.length, 1);
  assert.strictEqual(result.broken[0].name, "Take out trash");
  assert.strictEqual(result.maintained.length, 1);
  assert.strictEqual(result.maintained[0].name, "Laundry");
  console.log("PASS: testAggregateChoreStreaksDetectsMaintainedAndBroken");
}

function testAggregateChoreStreaksIgnoresCompletionsOutsideWindow() {
  const chores = [{ name: "Dishes", intervalDays: 2, completionHistory: ["2026-06-01", "2026-06-02"] }];
  const result = aggregateChoreStreaks(chores, "2026-07-20", "2026-07-26");
  assert.deepStrictEqual(result.maintained, []);
  assert.deepStrictEqual(result.broken, []);
  console.log("PASS: testAggregateChoreStreaksIgnoresCompletionsOutsideWindow");
}

function testAggregateChoreStreaksFirstEverCompletionCountsAsMaintained() {
  const chores = [{ name: "New chore", intervalDays: 7, completionHistory: ["2026-07-22"] }];
  const result = aggregateChoreStreaks(chores, "2026-07-20", "2026-07-26");
  assert.strictEqual(result.maintained.length, 1);
  assert.strictEqual(result.broken.length, 0);
  console.log("PASS: testAggregateChoreStreaksFirstEverCompletionCountsAsMaintained");
}

// ---------------------------------------------------------------------------
// Networking reminders due-vs-acted-on aggregation
// ---------------------------------------------------------------------------

function testAggregateNetworkingRemindersCountsDueAndActedOn() {
  const contacts = [
    { contact_name: "Jamie", company: "Ex Co", date: "2026-07-12" }, // thankYou due 2026-07-14 -> outside window
    { contact_name: "Alex", company: "Other Co", date: "2026-07-06" }, // twoWeek due 2026-07-20 -> in window
  ];
  const remindersData = { reminders: { "Alex::Other Co::2026-07-06": { twoWeek: "acknowledged" } }, annotations: {} };
  const result = aggregateNetworkingReminders(contacts, remindersData, "2026-07-20", "2026-07-26");
  assert.strictEqual(result.cameDue >= 1, true);
  assert.strictEqual(result.actedOn >= 1, true);
  console.log("PASS: testAggregateNetworkingRemindersCountsDueAndActedOn");
}

function testAggregateNetworkingRemindersNotActedOnWhenStillPending() {
  const contacts = [{ contact_name: "Alex", company: "Other Co", date: "2026-07-06" }]; // twoWeek due 2026-07-20
  const remindersData = { reminders: {}, annotations: {} };
  const result = aggregateNetworkingReminders(contacts, remindersData, "2026-07-20", "2026-07-26");
  assert.strictEqual(result.cameDue, 1);
  assert.strictEqual(result.actedOn, 0);
  console.log("PASS: testAggregateNetworkingRemindersNotActedOnWhenStillPending");
}

// ---------------------------------------------------------------------------
// Job Discovery volume/category aggregation
// ---------------------------------------------------------------------------

function testAggregateJobDiscoveryCountsByCategoryWithinWindow() {
  const candidates = [
    { category: "gtm", foundAt: "2026-07-21", status: "new" },
    { category: "gtm", foundAt: "2026-07-22", status: "promoted" },
    { category: "apm", foundAt: "2026-07-23", status: "new" },
    { category: "gtm", foundAt: "2026-07-01", status: "new" }, // outside window
  ];
  const result = aggregateJobDiscovery(candidates, "2026-07-20", "2026-07-26");
  assert.strictEqual(result.total, 3);
  assert.strictEqual(result.byCategory.gtm, 2);
  assert.strictEqual(result.byCategory.apm, 1);
  console.log("PASS: testAggregateJobDiscoveryCountsByCategoryWithinWindow");
}

testReadReturnsUnavailableWhenMissing();
testReadReturnsUnavailableOnCorruptJson();
testWriteThenReadRoundTrip();
testWriteThrowsOnEmptySummary();
testWriteThrowsOnInvalidApplications();
testWriteThrowsOnInvalidChores();
testWriteThrowsOnInvalidNetworking();
testWeekWindowEndingOnComputesTrailingSevenDays();
testIsInWeekBoundaries();
testAggregateApplicationsCountsSubmittedThisWeek();
testAggregateApplicationsComputesResponsesAsDeltaFromPreviousSnapshot();
testAggregateApplicationsNeverCountsNegativeDelta();
testAggregateChoreStreaksDetectsMaintainedAndBroken();
testAggregateChoreStreaksIgnoresCompletionsOutsideWindow();
testAggregateChoreStreaksFirstEverCompletionCountsAsMaintained();
testAggregateNetworkingRemindersCountsDueAndActedOn();
testAggregateNetworkingRemindersNotActedOnWhenStillPending();
testAggregateJobDiscoveryCountsByCategoryWithinWindow();
fs.unlinkSync(TMP);
console.log("PASS: all weekly_retro_store tests");
