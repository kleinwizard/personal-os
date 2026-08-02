const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  TASK_REGISTRY,
  parseSchtasksOutput,
  computeTaskHealth,
  isRecentTimestamp,
  checkMorningBriefFreshness,
  checkFreshnessByMtime,
  decideWatchdogAction,
  readWatchdogState,
  writeWatchdogState,
} = require("./lib/task_health_store");

const TMP = path.join(os.tmpdir(), `task_watchdog_state_test_${Date.now()}.json`);

// ---------------------------------------------------------------------------
// parseSchtasksOutput
// ---------------------------------------------------------------------------

const SAMPLE_SUCCESS = `
Folder: \\
HostName:                             DESKTOP-M0CGGPH
TaskName:                             \\PersonalOS-MorningBrief-Compile
Next Run Time:                        7/25/2026 6:00:00 AM
Status:                               Ready
Logon Mode:                           Interactive only
Last Run Time:                        7/24/2026 6:00:01 AM
Last Result:                          0
Author:                               DESKTOP-M0CGGPH\\Aiden
Scheduled Task State:                 Enabled
`;

const SAMPLE_FAILURE = `
TaskName:                             \\PersonalOS-GetActive-Wednesday
Next Run Time:                        7/29/2026 6:00:00 PM
Status:                               Ready
Last Run Time:                        7/23/2026 4:07:36 AM
Last Result:                          -2147020576
Scheduled Task State:                 Enabled
`;

const SAMPLE_RUNNING = `
TaskName:                             \\PersonalOS-EmailTriage-Mechanical
Next Run Time:                        7/24/2026 8:30:00 AM
Status:                               Running
Last Run Time:                        7/24/2026 8:20:02 AM
Last Result:                          267009
Scheduled Task State:                 Enabled
`;

const SAMPLE_NEVER_RUN = `
TaskName:                             \\PersonalOS-TaskWatchdog
Next Run Time:                        7/24/2026 9:00:00 PM
Status:                               Ready
Last Run Time:                        N/A
Last Result:                          267011
Scheduled Task State:                 Enabled
`;

function testParseSchtasksOutputSuccess() {
  const parsed = parseSchtasksOutput(SAMPLE_SUCCESS);
  assert.strictEqual(parsed.taskName, "PersonalOS-MorningBrief-Compile");
  assert.strictEqual(parsed.status, "Ready");
  assert.strictEqual(parsed.lastResult, 0);
  assert(parsed.lastRunTime instanceof Date);
  assert.strictEqual(parsed.lastRunTime.getFullYear(), 2026);
  assert.strictEqual(parsed.lastRunTime.getMonth(), 6); // July = index 6
  assert.strictEqual(parsed.lastRunTime.getDate(), 24);
  assert(parsed.nextRunTime instanceof Date);
  console.log("PASS: testParseSchtasksOutputSuccess");
}

function testParseSchtasksOutputNegativeResult() {
  const parsed = parseSchtasksOutput(SAMPLE_FAILURE);
  assert.strictEqual(parsed.taskName, "PersonalOS-GetActive-Wednesday");
  assert.strictEqual(parsed.lastResult, -2147020576);
  assert(parsed.lastRunTime instanceof Date);
  console.log("PASS: testParseSchtasksOutputNegativeResult");
}

function testParseSchtasksOutputRunning() {
  const parsed = parseSchtasksOutput(SAMPLE_RUNNING);
  assert.strictEqual(parsed.status, "Running");
  assert.strictEqual(parsed.lastResult, 267009);
  console.log("PASS: testParseSchtasksOutputRunning");
}

function testParseSchtasksOutputNeverRun() {
  const parsed = parseSchtasksOutput(SAMPLE_NEVER_RUN);
  assert.strictEqual(parsed.lastRunTime, null);
  console.log("PASS: testParseSchtasksOutputNeverRun");
}

// ---------------------------------------------------------------------------
// computeTaskHealth
// ---------------------------------------------------------------------------

function testComputeTaskHealthySuccessNotStale() {
  const taskConfig = { name: "JobSearch-DailyDigest", staleThresholdMinutes: 1560, window: null };
  const parsed = { status: "Ready", lastResult: 0, lastRunTime: new Date("2026-07-24T15:00:00Z"), nextRunTime: null };
  const now = new Date("2026-07-24T16:00:00Z"); // 1 hour later
  const result = computeTaskHealth({ taskConfig, parsed, now });
  assert.strictEqual(result.healthy, true);
  console.log("PASS: testComputeTaskHealthySuccessNotStale");
}

function testComputeTaskHealthFailedResult() {
  const taskConfig = { name: "PersonalOS-GetActive-Wednesday", staleThresholdMinutes: 10200, window: null };
  const parsed = { status: "Ready", lastResult: -2147020576, lastRunTime: new Date("2026-07-23T04:07:36Z"), nextRunTime: null };
  const now = new Date("2026-07-24T05:00:00Z");
  const result = computeTaskHealth({ taskConfig, parsed, now });
  assert.strictEqual(result.healthy, false);
  assert(/failed/i.test(result.reason), `reason should mention failure, got: ${result.reason}`);
  console.log("PASS: testComputeTaskHealthFailedResult");
}

function testComputeTaskHealthRunningTreatedAsHealthy() {
  const taskConfig = { name: "PersonalOS-EmailTriage-Mechanical", staleThresholdMinutes: 20, window: { startHour: 7, endHour: 23 } };
  const parsed = { status: "Running", lastResult: 267009, lastRunTime: new Date("2026-07-24T15:20:00Z"), nextRunTime: null };
  const now = new Date("2026-07-24T15:20:30Z");
  const result = computeTaskHealth({ taskConfig, parsed, now });
  assert.strictEqual(result.healthy, true);
  console.log("PASS: testComputeTaskHealthRunningTreatedAsHealthy");
}

function testComputeTaskHealthStaleWithinWindow() {
  // 07:00-23:00 window (local wall-clock hours -- window checks use getHours(),
  // not UTC, since Windows Task Scheduler times are local). Last run 45 min
  // ago (exceeds the 20-min threshold), "now" constructed via the local Date
  // constructor so this test is deterministic regardless of the machine's tz.
  const taskConfig = { name: "PersonalOS-EmailTriage-Mechanical", staleThresholdMinutes: 20, window: { startHour: 7, endHour: 23 } };
  const now = new Date(2026, 6, 24, 15, 0, 0); // local 3pm -- inside window
  const parsed = { status: "Ready", lastResult: 0, lastRunTime: new Date(now.getTime() - 45 * 60000), nextRunTime: null };
  const result = computeTaskHealth({ taskConfig, parsed, now });
  assert.strictEqual(result.healthy, false);
  assert(/stale/i.test(result.reason), `reason should mention staleness, got: ${result.reason}`);
  console.log("PASS: testComputeTaskHealthStaleWithinWindow");
}

function testComputeTaskHealthNotStaleOutsideWindow() {
  // Same gap as above but "now" is outside the 07-23 local window, so staleness
  // shouldn't be judged (task isn't expected to be running right now).
  const taskConfig = { name: "PersonalOS-EmailTriage-Mechanical", staleThresholdMinutes: 20, window: { startHour: 7, endHour: 23 } };
  const now = new Date(2026, 6, 24, 3, 0, 0); // local 3am -- outside window
  const parsed = { status: "Ready", lastResult: 0, lastRunTime: new Date(now.getTime() - 45 * 60000), nextRunTime: null };
  const result = computeTaskHealth({ taskConfig, parsed, now });
  assert.strictEqual(result.healthy, true);
  console.log("PASS: testComputeTaskHealthNotStaleOutsideWindow");
}

function testComputeTaskHealthFreshnessOverride() {
  // schtasks reports success and not stale, but the underlying data file wasn't
  // actually refreshed -- freshnessResult:false should override to unhealthy.
  const taskConfig = { name: "PersonalOS-EmailTriage-Mechanical", staleThresholdMinutes: 20, window: { startHour: 7, endHour: 23 } };
  const now = new Date("2026-07-24T15:05:00Z");
  const parsed = { status: "Ready", lastResult: 0, lastRunTime: new Date("2026-07-24T15:00:00Z"), nextRunTime: null };
  const result = computeTaskHealth({ taskConfig, parsed, now, freshnessResult: false });
  assert.strictEqual(result.healthy, false);
  assert(/fresh/i.test(result.reason), `reason should mention freshness, got: ${result.reason}`);
  console.log("PASS: testComputeTaskHealthFreshnessOverride");
}

function testComputeTaskHealthNeverRunIsUnhealthy() {
  const taskConfig = { name: "PersonalOS-TaskWatchdog", staleThresholdMinutes: 30, window: null };
  const parsed = { status: "Ready", lastResult: 267011, lastRunTime: null, nextRunTime: new Date("2026-07-24T21:00:00Z") };
  const now = new Date("2026-07-24T15:05:00Z");
  const result = computeTaskHealth({ taskConfig, parsed, now });
  assert.strictEqual(result.healthy, false);
  console.log("PASS: testComputeTaskHealthNeverRunIsUnhealthy");
}

// ---------------------------------------------------------------------------
// freshness helpers
// ---------------------------------------------------------------------------

function testIsRecentTimestamp() {
  const now = new Date("2026-07-24T15:00:00Z");
  assert.strictEqual(isRecentTimestamp("2026-07-24T14:50:00Z", now, 20), true);
  assert.strictEqual(isRecentTimestamp("2026-07-24T14:30:00Z", now, 20), false);
  assert.strictEqual(isRecentTimestamp(null, now, 20), false);
  console.log("PASS: testIsRecentTimestamp");
}

function testCheckMorningBriefFreshnessBeforeSixAmTolerant() {
  // Before 6am local judgment hour, it's too early to expect today's compile yet.
  // Constructed via the local Date constructor (not an ISO offset string) so
  // getHours() returns exactly 5 regardless of the machine running this test.
  const now = new Date(2026, 6, 24, 5, 0, 0);
  const data = { dateFor: "2026-07-23", compiledAt: "2026-07-23T13:00:00Z" };
  assert.strictEqual(checkMorningBriefFreshness(data, now), true);
  console.log("PASS: testCheckMorningBriefFreshnessBeforeSixAmTolerant");
}

function testCheckMorningBriefFreshnessAfterSixAmMismatch() {
  const now = new Date(2026, 6, 24, 9, 0, 0); // local 9am, well after 6am
  const data = { dateFor: "2026-07-23", compiledAt: "2026-07-23T13:00:00Z" };
  assert.strictEqual(checkMorningBriefFreshness(data, now), false);
  console.log("PASS: testCheckMorningBriefFreshnessAfterSixAmMismatch");
}

function testCheckMorningBriefFreshnessAfterSixAmMatch() {
  const now = new Date(2026, 6, 24, 9, 0, 0);
  const data = { dateFor: "2026-07-24", compiledAt: "2026-07-24T13:00:00Z" };
  assert.strictEqual(checkMorningBriefFreshness(data, now), true);
  console.log("PASS: testCheckMorningBriefFreshnessAfterSixAmMatch");
}

function testCheckFreshnessByMtime() {
  const now = new Date("2026-07-24T15:00:00Z").getTime();
  const recentMtime = now - 60 * 60 * 1000; // 1 hour ago
  const staleMtime = now - 30 * 60 * 60 * 1000; // 30 hours ago
  assert.strictEqual(checkFreshnessByMtime(recentMtime, now, 1560), true);
  assert.strictEqual(checkFreshnessByMtime(staleMtime, now, 1560), false);
  console.log("PASS: testCheckFreshnessByMtime");
}

// ---------------------------------------------------------------------------
// decideWatchdogAction (retry-capping logic)
// ---------------------------------------------------------------------------

function freshState() {
  return { status: "unknown", attempts: 0, lastAttemptAt: null, lastKnownGoodAt: null, lastCheckedAt: null };
}

function testDecideWatchdogActionHealthyResets() {
  const now = new Date("2026-07-24T15:00:00Z");
  const prior = { status: "retrying", attempts: 2, lastAttemptAt: "2026-07-24T14:50:00Z", lastKnownGoodAt: null, lastCheckedAt: null };
  const { newState, shouldRetrigger } = decideWatchdogAction(prior, true, now, { retryIntervalMinutes: 15, maxAttempts: 3 });
  assert.strictEqual(newState.status, "healthy");
  assert.strictEqual(newState.attempts, 0);
  assert.strictEqual(newState.lastKnownGoodAt, now.toISOString());
  assert.strictEqual(shouldRetrigger, false);
  console.log("PASS: testDecideWatchdogActionHealthyResets");
}

function testDecideWatchdogActionFirstFailureRetriggersImmediately() {
  const now = new Date("2026-07-24T15:00:00Z");
  const { newState, shouldRetrigger } = decideWatchdogAction(freshState(), false, now, { retryIntervalMinutes: 15, maxAttempts: 3 });
  assert.strictEqual(shouldRetrigger, true);
  assert.strictEqual(newState.status, "retrying");
  assert.strictEqual(newState.attempts, 1);
  assert.strictEqual(newState.lastAttemptAt, now.toISOString());
  console.log("PASS: testDecideWatchdogActionFirstFailureRetriggersImmediately");
}

function testDecideWatchdogActionWaitsOutRetryInterval() {
  const priorAttemptTime = new Date("2026-07-24T15:00:00Z");
  const state1 = decideWatchdogAction(freshState(), false, priorAttemptTime, { retryIntervalMinutes: 15, maxAttempts: 3 }).newState;
  // Check again 5 minutes later -- still within the 15-minute retry interval.
  const soon = new Date("2026-07-24T15:05:00Z");
  const { newState, shouldRetrigger } = decideWatchdogAction(state1, false, soon, { retryIntervalMinutes: 15, maxAttempts: 3 });
  assert.strictEqual(shouldRetrigger, false);
  assert.strictEqual(newState.attempts, 1, "attempts should not increment while waiting out the interval");
  assert.strictEqual(newState.status, "retrying");
  console.log("PASS: testDecideWatchdogActionWaitsOutRetryInterval");
}

function testDecideWatchdogActionRetriggersAfterIntervalElapses() {
  const priorAttemptTime = new Date("2026-07-24T15:00:00Z");
  const state1 = decideWatchdogAction(freshState(), false, priorAttemptTime, { retryIntervalMinutes: 15, maxAttempts: 3 }).newState;
  const later = new Date("2026-07-24T15:16:00Z"); // 16 minutes later, interval elapsed
  const { newState, shouldRetrigger } = decideWatchdogAction(state1, false, later, { retryIntervalMinutes: 15, maxAttempts: 3 });
  assert.strictEqual(shouldRetrigger, true);
  assert.strictEqual(newState.attempts, 2);
  console.log("PASS: testDecideWatchdogActionRetriggersAfterIntervalElapses");
}

function testDecideWatchdogActionStopsAfterMaxAttempts() {
  let state = freshState();
  let t = new Date("2026-07-24T15:00:00Z");
  const config = { retryIntervalMinutes: 15, maxAttempts: 3 };
  // Attempt 1
  ({ newState: state } = decideWatchdogAction(state, false, t, config));
  assert.strictEqual(state.attempts, 1);
  // Attempt 2 (interval elapsed)
  t = new Date(t.getTime() + 16 * 60000);
  ({ newState: state } = decideWatchdogAction(state, false, t, config));
  assert.strictEqual(state.attempts, 2);
  // Attempt 3 (interval elapsed)
  t = new Date(t.getTime() + 16 * 60000);
  ({ newState: state } = decideWatchdogAction(state, false, t, config));
  assert.strictEqual(state.attempts, 3);
  // Now maxAttempts reached -- next check (interval elapsed again) should flip to "failed"
  // and NOT retrigger again, no matter how much more time passes.
  t = new Date(t.getTime() + 16 * 60000);
  const result4 = decideWatchdogAction(state, false, t, config);
  assert.strictEqual(result4.shouldRetrigger, false);
  assert.strictEqual(result4.newState.status, "failed");
  state = result4.newState;
  // Even much later, still failed, still no retrigger.
  t = new Date(t.getTime() + 24 * 60 * 60000);
  const result5 = decideWatchdogAction(state, false, t, config);
  assert.strictEqual(result5.shouldRetrigger, false);
  assert.strictEqual(result5.newState.status, "failed");
  console.log("PASS: testDecideWatchdogActionStopsAfterMaxAttempts");
}

function testDecideWatchdogActionFailedRecoversOnHealthy() {
  const failedState = { status: "failed", attempts: 3, lastAttemptAt: "2026-07-24T15:00:00Z", lastKnownGoodAt: null, lastCheckedAt: "2026-07-24T16:00:00Z" };
  const now = new Date("2026-07-24T20:00:00Z");
  const { newState, shouldRetrigger } = decideWatchdogAction(failedState, true, now, { retryIntervalMinutes: 15, maxAttempts: 3 });
  assert.strictEqual(newState.status, "healthy");
  assert.strictEqual(newState.attempts, 0);
  assert.strictEqual(shouldRetrigger, false);
  console.log("PASS: testDecideWatchdogActionFailedRecoversOnHealthy");
}

// ---------------------------------------------------------------------------
// readWatchdogState / writeWatchdogState
// ---------------------------------------------------------------------------

function testReadWatchdogStateUnavailableWhenMissing() {
  if (fs.existsSync(TMP)) fs.unlinkSync(TMP);
  const data = readWatchdogState(TMP);
  assert.strictEqual(data.available, false);
  assert.deepStrictEqual(data.tasks, {});
  console.log("PASS: testReadWatchdogStateUnavailableWhenMissing");
}

function testWriteThenReadWatchdogStateRoundTrip() {
  const payload = { tasks: { "JobSearch-DailyDigest": freshState() } };
  writeWatchdogState(TMP, payload);
  const reread = readWatchdogState(TMP);
  assert.strictEqual(reread.available, true);
  assert.strictEqual(reread.tasks["JobSearch-DailyDigest"].status, "unknown");
  console.log("PASS: testWriteThenReadWatchdogStateRoundTrip");
}

function testTaskRegistryCoversAllSevenTasks() {
  const expectedNames = [
    "PersonalOS-GetActive-Sunday",
    "PersonalOS-GetActive-Wednesday",
    "PersonalOS-EmailTriage-Mechanical",
    "PersonalOS-EmailTriage-Judgment",
    "PersonalOS-MorningBrief-Compile",
    "JobSearch-JobDiscovery",
    "JobSearch-DailyDigest",
  ];
  const registryNames = TASK_REGISTRY.map(t => t.name);
  expectedNames.forEach(name => {
    assert(registryNames.includes(name), `TASK_REGISTRY missing ${name}`);
  });
  console.log("PASS: testTaskRegistryCoversAllSevenTasks");
}

testParseSchtasksOutputSuccess();
testParseSchtasksOutputNegativeResult();
testParseSchtasksOutputRunning();
testParseSchtasksOutputNeverRun();
testComputeTaskHealthySuccessNotStale();
testComputeTaskHealthFailedResult();
testComputeTaskHealthRunningTreatedAsHealthy();
testComputeTaskHealthStaleWithinWindow();
testComputeTaskHealthNotStaleOutsideWindow();
testComputeTaskHealthFreshnessOverride();
testComputeTaskHealthNeverRunIsUnhealthy();
testIsRecentTimestamp();
testCheckMorningBriefFreshnessBeforeSixAmTolerant();
testCheckMorningBriefFreshnessAfterSixAmMismatch();
testCheckMorningBriefFreshnessAfterSixAmMatch();
testCheckFreshnessByMtime();
testDecideWatchdogActionHealthyResets();
testDecideWatchdogActionFirstFailureRetriggersImmediately();
testDecideWatchdogActionWaitsOutRetryInterval();
testDecideWatchdogActionRetriggersAfterIntervalElapses();
testDecideWatchdogActionStopsAfterMaxAttempts();
testDecideWatchdogActionFailedRecoversOnHealthy();
testReadWatchdogStateUnavailableWhenMissing();
testWriteThenReadWatchdogStateRoundTrip();
testTaskRegistryCoversAllSevenTasks();
if (fs.existsSync(TMP)) fs.unlinkSync(TMP);
console.log("PASS: all task_health_store tests");
