// personal-os/lib/task_health_store.js
//
// Pure logic backing the task watchdog: parsing `schtasks /Query /TN <name>
// /V /FO LIST` output, judging whether a task is actually healthy (not just
// "exit code 0" -- a task can succeed and still not have accomplished
// anything, so a freshness check on the data file it's supposed to produce
// can override a nominally-successful schtasks result), and the
// bounded-retry state machine the watchdog script drives. All fs/exec I/O
// lives in scripts/task_watchdog.js -- this module only touches the
// watchdog's own small state file (same available:false degrade-gracefully
// pattern as the other *_store.js modules).
const fs = require("fs");

// SCHED_S_TASK_RUNNING -- Windows' own "still running" sentinel. schtasks
// reports this as Last Result while Status is "Running"; it is not a failure,
// it's a snapshot taken mid-execution of the *previous* run's result field.
const SCHED_S_TASK_RUNNING = 267009;

// The 7 pre-existing scheduled tasks this watchdog covers, plus the cadence
// each is expected to keep. staleThresholdMinutes follows the two thresholds
// given explicitly in the design (mechanical email triage: 20 min during its
// active window; daily jobs: 26 hours = 24h cadence + 2h grace) and extends
// the same reasoning to the rest:
//   - EmailTriage-Judgment: hourly cadence, ~90 min covers a missed tick plus grace.
//   - GetActive Sun/Wed: weekly cadence, 7 days + 2h grace.
// `window` restricts staleness judgment to the hours the task is actually
// expected to be firing (Windows Task Scheduler times are local wall-clock,
// so window checks use local getHours(), not UTC) -- outside the window a
// long gap since the last run is expected, not a miss. `window: null` means
// always-eligible for a staleness check (daily/weekly jobs with one shot).
const TASK_REGISTRY = [
  { name: "PersonalOS-GetActive-Sunday", label: "Get Active (Sun)", staleThresholdMinutes: 7 * 24 * 60 + 120, window: null },
  { name: "PersonalOS-GetActive-Wednesday", label: "Get Active (Wed)", staleThresholdMinutes: 7 * 24 * 60 + 120, window: null },
  { name: "PersonalOS-EmailTriage-Mechanical", label: "Email Triage (Mech)", staleThresholdMinutes: 20, window: { startHour: 7, endHour: 23 } },
  { name: "PersonalOS-EmailTriage-Judgment", label: "Email Triage (Judg)", staleThresholdMinutes: 90, window: { startHour: 7, endHour: 23 } },
  { name: "PersonalOS-MorningBrief-Compile", label: "Morning Brief", staleThresholdMinutes: 26 * 60, window: null },
  { name: "JobSearch-JobDiscovery", label: "Job Discovery", staleThresholdMinutes: 26 * 60, window: null },
  { name: "JobSearch-DailyDigest", label: "Daily Digest", staleThresholdMinutes: 26 * 60, window: null },
];

const TASK_NAME_ALLOWLIST = new Set(TASK_REGISTRY.map(t => t.name));

// ---------------------------------------------------------------------------
// schtasks output parsing
// ---------------------------------------------------------------------------

function parseSchtasksDateTime(str) {
  if (!str) return null;
  const trimmed = str.trim();
  if (trimmed === "" || trimmed.toUpperCase() === "N/A") return null;
  const m = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return null;
  let [, month, day, year, hour, minute, second, ampm] = m;
  hour = Number(hour);
  if (ampm.toUpperCase() === "PM" && hour !== 12) hour += 12;
  if (ampm.toUpperCase() === "AM" && hour === 12) hour = 0;
  return new Date(Number(year), Number(month) - 1, Number(day), hour, Number(minute), Number(second));
}

function extractField(text, label) {
  const re = new RegExp(`^${label}:\\s*(.*)$`, "m");
  const m = text.match(re);
  return m ? m[1].trim() : null;
}

// Parses the `/FO LIST` text output of `schtasks /Query /TN <name> /V`.
// Returns { taskName, status, lastRunTime: Date|null, lastResult: number|null, nextRunTime: Date|null }.
function parseSchtasksOutput(text) {
  const rawTaskName = extractField(text, "TaskName");
  const taskName = rawTaskName ? rawTaskName.replace(/^\\/, "") : null;
  const status = extractField(text, "Status");
  const lastRunTime = parseSchtasksDateTime(extractField(text, "Last Run Time"));
  const nextRunTime = parseSchtasksDateTime(extractField(text, "Next Run Time"));
  const lastResultRaw = extractField(text, "Last Result");
  const lastResult = lastResultRaw !== null && lastResultRaw !== "" ? Number(lastResultRaw) : null;
  return { taskName, status, lastRunTime, lastResult, nextRunTime };
}

// ---------------------------------------------------------------------------
// Health judgment
// ---------------------------------------------------------------------------

function isCurrentlyRunning(parsed) {
  return parsed.status === "Running" || parsed.lastResult === SCHED_S_TASK_RUNNING;
}

function withinWindow(now, window) {
  if (!window) return true;
  const hour = now.getHours();
  return hour >= window.startHour && hour < window.endHour;
}

// Combines the schtasks-reported result with an optional freshness check
// (freshnessResult: true/false/undefined) into a single healthy/unhealthy
// verdict with a human-readable reason.
function computeTaskHealth({ taskConfig, parsed, now, freshnessResult }) {
  if (isCurrentlyRunning(parsed)) {
    return { healthy: true, reason: "currently running" };
  }
  if (parsed.lastRunTime === null) {
    return { healthy: false, reason: "never run" };
  }
  if (parsed.lastResult !== 0) {
    return { healthy: false, reason: `last run failed (Last Result: ${parsed.lastResult})` };
  }
  if (withinWindow(now, taskConfig.window)) {
    const minutesSince = (now.getTime() - parsed.lastRunTime.getTime()) / 60000;
    if (minutesSince > taskConfig.staleThresholdMinutes) {
      return { healthy: false, reason: `stale: no run in ${Math.round(minutesSince)} min (threshold ${taskConfig.staleThresholdMinutes})` };
    }
  }
  if (freshnessResult === false) {
    return { healthy: false, reason: "schtasks reports success but the underlying data file was not freshly updated" };
  }
  return { healthy: true, reason: "ok" };
}

// ---------------------------------------------------------------------------
// Freshness helpers -- pure functions over already-read data, no fs access.
// ---------------------------------------------------------------------------

function isRecentTimestamp(isoString, now, maxAgeMinutes) {
  if (!isoString) return false;
  const t = new Date(isoString).getTime();
  if (Number.isNaN(t)) return false;
  return (now.getTime() - t) / 60000 <= maxAgeMinutes;
}

function todayStrLocal(d) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// Morning brief is expected to compile once, early each morning. Before 6am
// local, today's compile may not have happened yet -- that's not a miss, so
// tolerate it. From 6am on, dateFor must match today's date.
function checkMorningBriefFreshness(data, now) {
  if (now.getHours() < 6) return true;
  return data && data.dateFor === todayStrLocal(now);
}

function checkFreshnessByMtime(mtimeMs, nowMs, maxAgeMinutes) {
  return (nowMs - mtimeMs) / 60000 <= maxAgeMinutes;
}

// ---------------------------------------------------------------------------
// Retry-until-success, bounded -- the watchdog's core state machine.
// ---------------------------------------------------------------------------

function decideWatchdogAction(taskState, isHealthy, now, config) {
  const nowIso = now.toISOString();
  if (isHealthy) {
    return {
      newState: {
        status: "healthy",
        attempts: 0,
        lastAttemptAt: null,
        lastKnownGoodAt: nowIso,
        lastCheckedAt: nowIso,
      },
      shouldRetrigger: false,
    };
  }

  if (taskState.status === "failed") {
    // Already exhausted retries on a prior check. Stays a persistent failure
    // -- no more auto-retriggers -- until a natural success is observed
    // (isHealthy branch above resets it).
    return { newState: { ...taskState, lastCheckedAt: nowIso }, shouldRetrigger: false };
  }

  if (taskState.attempts >= config.maxAttempts) {
    return {
      newState: { ...taskState, status: "failed", lastCheckedAt: nowIso },
      shouldRetrigger: false,
    };
  }

  if (taskState.lastAttemptAt) {
    const minutesSinceAttempt = (now.getTime() - new Date(taskState.lastAttemptAt).getTime()) / 60000;
    if (minutesSinceAttempt < config.retryIntervalMinutes) {
      // Still waiting out the retry interval -- no action this check.
      return { newState: { ...taskState, status: "retrying", lastCheckedAt: nowIso }, shouldRetrigger: false };
    }
  }

  // Time to (re)trigger.
  const attempts = taskState.attempts + 1;
  return {
    newState: {
      status: "retrying",
      attempts,
      lastAttemptAt: nowIso,
      lastKnownGoodAt: taskState.lastKnownGoodAt || null,
      lastCheckedAt: nowIso,
    },
    shouldRetrigger: true,
  };
}

// ---------------------------------------------------------------------------
// Watchdog state file (data/task_watchdog_state.json) -- same
// available:false-when-missing pattern as the other *_store.js modules.
// ---------------------------------------------------------------------------

function defaultData() {
  return { tasks: {} };
}

function readWatchdogState(filePath) {
  if (!fs.existsSync(filePath)) {
    return { available: false, ...defaultData() };
  }
  try {
    const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return { available: true, ...data };
  } catch (err) {
    return { available: false, ...defaultData() };
  }
}

function writeWatchdogState(filePath, data) {
  if (typeof data.tasks !== "object" || data.tasks === null) {
    throw new Error("tasks must be an object");
  }
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

module.exports = {
  TASK_REGISTRY,
  TASK_NAME_ALLOWLIST,
  SCHED_S_TASK_RUNNING,
  parseSchtasksOutput,
  parseSchtasksDateTime,
  computeTaskHealth,
  isCurrentlyRunning,
  isRecentTimestamp,
  checkMorningBriefFreshness,
  checkFreshnessByMtime,
  decideWatchdogAction,
  readWatchdogState,
  writeWatchdogState,
};
