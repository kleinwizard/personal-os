#!/usr/bin/env node
// personal-os/scripts/task_watchdog.js
//
// Watchdog for the 7 pre-existing personal-os / job-search scheduled tasks
// (plus itself, once registered as an 8th). Queries each task's real status
// via `schtasks /Query`, judges health (schtasks result + a data-freshness
// check where a data file makes it cheap), and re-triggers any unhealthy
// task via `schtasks /Run`, bounded by lib/task_health_store's
// decideWatchdogAction retry-cap state machine (retry every ~15 min, up to
// 3 attempts, then surface as a persistent failure rather than retry
// forever). Meant to run on its own schedule (PersonalOS-TaskWatchdog,
// every 15-20 min) -- this script itself does one pass and exits.
//
// Security: every schtasks invocation uses execFile with an argument array
// (never a shell string), and the task name is always drawn from
// TASK_REGISTRY / TASK_NAME_ALLOWLIST -- never from unvalidated input --
// same discipline as server.js's CANDIDATE_ID_RE allowlisting.
const path = require("path");
const fs = require("fs");
const { execFile } = require("child_process");
const {
  TASK_REGISTRY,
  TASK_NAME_ALLOWLIST,
  parseSchtasksOutput,
  computeTaskHealth,
  isRecentTimestamp,
  checkMorningBriefFreshness,
  checkFreshnessByMtime,
  decideWatchdogAction,
  readWatchdogState,
  writeWatchdogState,
} = require("../lib/task_health_store");

const PERSONAL_OS_DIR = path.join(__dirname, "..");
const JOB_SEARCH_DIR = path.join(PERSONAL_OS_DIR, "..", "..", "job-search", "job-search");
const STATE_PATH = path.join(PERSONAL_OS_DIR, "data", "task_watchdog_state.json");
const EMAIL_TRIAGE_PATH = path.join(PERSONAL_OS_DIR, "data", "email_triage.json");
const MORNING_BRIEF_PATH = path.join(PERSONAL_OS_DIR, "data", "morning_brief.json");
const CANDIDATES_PATH = path.join(JOB_SEARCH_DIR, "candidates.json");

const RETRY_CONFIG = { retryIntervalMinutes: 15, maxAttempts: 3 };

function queryTask(name) {
  return new Promise(resolve => {
    // Name is always a TASK_REGISTRY member (validated by the caller) --
    // execFile with an argument array, never a shell string.
    execFile("schtasks", ["/Query", "/TN", name, "/V", "/FO", "LIST"], { timeout: 15000, maxBuffer: 1024 * 1024 }, (err, stdout) => {
      if (err) {
        resolve({ ok: false, error: err.message, stdout: stdout || "" });
        return;
      }
      resolve({ ok: true, stdout });
    });
  });
}

function runTask(name) {
  return new Promise(resolve => {
    execFile("schtasks", ["/Run", "/TN", name], { timeout: 15000, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        resolve({ ok: false, error: (stderr || err.message || "").trim() });
        return;
      }
      resolve({ ok: true, stdout: (stdout || "").trim() });
    });
  });
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (err) {
    return null;
  }
}

// Freshness check dispatcher -- returns true/false/undefined (undefined =
// no freshness signal defined for this task, fall back to schtasks alone).
function computeFreshnessResult(taskName, now) {
  if (taskName === "PersonalOS-EmailTriage-Mechanical") {
    const data = readJsonSafe(EMAIL_TRIAGE_PATH);
    if (!data) return undefined; // no scan has ever produced this file -- schtasks result covers it
    return isRecentTimestamp(data.lastScanAt, now, 20);
  }
  if (taskName === "PersonalOS-MorningBrief-Compile") {
    const data = readJsonSafe(MORNING_BRIEF_PATH);
    if (!data) return undefined;
    return checkMorningBriefFreshness(data, now);
  }
  if (taskName === "JobSearch-JobDiscovery") {
    try {
      const mtimeMs = fs.statSync(CANDIDATES_PATH).mtimeMs;
      return checkFreshnessByMtime(mtimeMs, now.getTime(), 26 * 60);
    } catch (err) {
      return undefined; // candidates.json doesn't exist yet -- no signal
    }
  }
  return undefined;
}

async function main() {
  const now = new Date();
  const existingState = readWatchdogState(STATE_PATH);
  const tasks = { ...existingState.tasks };
  const report = [];

  for (const taskConfig of TASK_REGISTRY) {
    if (!TASK_NAME_ALLOWLIST.has(taskConfig.name)) continue; // defense in depth; registry is the source of truth

    const queryResult = await queryTask(taskConfig.name);
    let healthy = false;
    let reason = "schtasks query failed";
    if (queryResult.ok) {
      const parsed = parseSchtasksOutput(queryResult.stdout);
      const freshnessResult = computeFreshnessResult(taskConfig.name, now);
      const health = computeTaskHealth({ taskConfig, parsed, now, freshnessResult });
      healthy = health.healthy;
      reason = health.reason;
    } else {
      reason = `schtasks query failed: ${queryResult.error}`;
    }

    const priorState = tasks[taskConfig.name] || { status: "unknown", attempts: 0, lastAttemptAt: null, lastKnownGoodAt: null, lastCheckedAt: null };
    const { newState, shouldRetrigger } = decideWatchdogAction(priorState, healthy, now, RETRY_CONFIG);
    tasks[taskConfig.name] = newState;

    let retriggerOutcome = null;
    if (shouldRetrigger) {
      const runResult = await runTask(taskConfig.name);
      retriggerOutcome = runResult.ok ? "triggered" : `trigger failed: ${runResult.error}`;
    }

    report.push({
      name: taskConfig.name,
      label: taskConfig.label,
      healthy,
      reason,
      status: newState.status,
      attempts: newState.attempts,
      lastKnownGoodAt: newState.lastKnownGoodAt,
      retriggered: shouldRetrigger,
      retriggerOutcome,
    });
  }

  writeWatchdogState(STATE_PATH, { tasks, lastRunAt: now.toISOString() });

  for (const r of report) {
    const flag = r.healthy ? "OK" : "FLAG";
    const trigger = r.retriggered ? ` -> RETRIGGERED (${r.retriggerOutcome})` : "";
    console.log(`[${flag}] ${r.name}: ${r.reason} [status=${r.status} attempts=${r.attempts}]${trigger}`);
  }
  const unhealthyCount = report.filter(r => !r.healthy).length;
  console.log(`\nWatchdog pass complete: ${report.length} tasks checked, ${unhealthyCount} flagged.`);
}

if (require.main === module) {
  main().catch(err => {
    console.error("task_watchdog failed:", err);
    process.exitCode = 1;
  });
}

module.exports = { main };
