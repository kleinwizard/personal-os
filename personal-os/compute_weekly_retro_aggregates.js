// personal-os/compute_weekly_retro_aggregates.js
//
// Deterministic aggregation step of the weekly retrospective compile --
// plain arithmetic over already-collected data (tracker.csv, chores.json,
// networking.csv + networking_reminders.json, candidates.json), no LLM
// judgment involved. Run directly by scripts/run_weekly_retro_compile.ps1
// *before* invoking `claude -p`, writing its output to
// data/weekly_retro_aggregates.json for that prose-summary step to Read.
// `run(config)` is exported/config-overridable the same way server.js's
// createServer(config) is, so this is testable against fixtures without
// touching the real job-search sibling repo or personal-os/data.
const fs = require("fs");
const path = require("path");
const { readJobSearchSummary } = require("./lib/job_search_reader");
const { readChores } = require("./lib/chores_store");
const { readNetworkingLog } = require("./lib/networking_reader");
const { readNetworkingReminders } = require("./lib/networking_reminders_store");
const {
  readWeeklyRetro, weekWindowEndingOn,
  aggregateApplications, aggregateChoreStreaks, aggregateNetworkingReminders, aggregateJobDiscovery,
} = require("./lib/weekly_retro_store");

const JOB_SEARCH_REPO_DIR = path.join(__dirname, "..", "..", "job-search", "job-search");
const DEFAULT_TRACKER_PATH = path.join(JOB_SEARCH_REPO_DIR, "tracker.csv");
const DEFAULT_CANDIDATES_PATH = path.join(JOB_SEARCH_REPO_DIR, "candidates.json");
const DEFAULT_NETWORKING_CSV_PATH = path.join(JOB_SEARCH_REPO_DIR, "networking.csv");
const { readCandidates } = require(path.join(JOB_SEARCH_REPO_DIR, "lib", "candidates_store"));

const DEFAULT_CHORES_PATH = path.join(__dirname, "data", "chores.json");
const DEFAULT_NETWORKING_REMINDERS_PATH = path.join(__dirname, "data", "networking_reminders.json");
const DEFAULT_WEEKLY_RETRO_PATH = path.join(__dirname, "data", "weekly_retro.json");
const DEFAULT_OUTPUT_PATH = path.join(__dirname, "data", "weekly_retro_aggregates.json");

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function run(config = {}) {
  const trackerPath = config.trackerPath || DEFAULT_TRACKER_PATH;
  const candidatesPath = config.candidatesPath || DEFAULT_CANDIDATES_PATH;
  const networkingCsvPath = config.networkingCsvPath || DEFAULT_NETWORKING_CSV_PATH;
  const choresPath = config.choresPath || DEFAULT_CHORES_PATH;
  const remindersPath = config.remindersPath || DEFAULT_NETWORKING_REMINDERS_PATH;
  const previousRetroPath = config.previousRetroPath || DEFAULT_WEEKLY_RETRO_PATH;
  const outputPath = config.outputPath || DEFAULT_OUTPUT_PATH;
  const today = config.today || todayStr();

  const { weekStart, weekEnd } = weekWindowEndingOn(today);

  const jobSearch = readJobSearchSummary(trackerPath, today);
  const chores = readChores(choresPath);
  const networkingLog = readNetworkingLog(networkingCsvPath);
  const remindersData = readNetworkingReminders(remindersPath);
  const candidatesData = readCandidates(candidatesPath);
  const previousRetro = readWeeklyRetro(previousRetroPath);

  const previousByStatus = previousRetro.available ? previousRetro.applications.byStatus : {};

  const output = {
    weekOf: weekStart,
    weekEndDate: weekEnd,
    applications: aggregateApplications(jobSearch.rows, weekStart, weekEnd, previousByStatus),
    chores: aggregateChoreStreaks(chores.chores, weekStart, weekEnd),
    networking: aggregateNetworkingReminders(networkingLog.contacts || [], remindersData, weekStart, weekEnd),
    jobDiscovery: aggregateJobDiscovery(candidatesData.candidates || [], weekStart, weekEnd),
  };
  fs.writeFileSync(outputPath, JSON.stringify(output, null, 2));
  return { ...output, outputPath };
}

module.exports = { run };

if (require.main === module) {
  const result = run();
  console.log(`Wrote weekly retro aggregates for ${result.weekOf}..${result.weekEndDate} to ${result.outputPath}`);
}
