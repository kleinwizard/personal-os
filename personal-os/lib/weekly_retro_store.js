// personal-os/lib/weekly_retro_store.js
//
// Weekly retrospective digest -- same architectural role as
// morning_brief_store.js, but compiled once a week instead of once a day.
// This module holds two things:
//   1. The validated read/write store for data/weekly_retro.json (same
//      available:false-on-missing/corrupt degrade pattern as every other
//      *_store.js in this codebase).
//   2. The pure, deterministic aggregation functions that turn already-loaded
//      tracker rows / chores / networking contacts+reminders / candidates
//      into this week's counts. These are plain arithmetic over structured
//      data Aiden's dashboard has already collected -- no LLM judgment
//      involved, and no fs/network access here (compute_weekly_retro_
//      aggregates.js does the reading and calls into these). The one thing
//      that DOES need judgment -- framing these numbers into a short prose
//      summary -- is deliberately left out of this module; that's what
//      scripts/weekly_retro_compile_prompt.txt's `claude -p` step is for.
const fs = require("fs");

// ---------------------------------------------------------------------------
// Week window helpers
// ---------------------------------------------------------------------------

function parseDateUTC(str) {
  const [y, m, d] = str.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function formatDateUTC(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

// The retro covers a rolling trailing 7-day window ending on the given date
// (inclusive on both ends), rather than a fixed Mon-Sun calendar week -- this
// keeps it correct regardless of which day it actually runs on, while still
// being scheduled for Sunday evening by default.
function weekWindowEndingOn(dateStr) {
  const weekEnd = dateStr;
  const weekStart = formatDateUTC(parseDateUTC(dateStr) - 6 * 86400000);
  return { weekStart, weekEnd };
}

// ISO YYYY-MM-DD strings sort lexically the same as chronologically, so a
// plain string comparison is enough -- no need for date parsing here.
function isInWeek(dateStr, weekStart, weekEnd) {
  if (typeof dateStr !== "string" || dateStr.length === 0) return false;
  return dateStr >= weekStart && dateStr <= weekEnd;
}

// ---------------------------------------------------------------------------
// Applications: submitted this week vs. responses received this week.
// ---------------------------------------------------------------------------
//
// tracker.csv (job_search_reader.js's rows) has no per-row status-change
// timestamp -- only date_applied and the CURRENT status. There is no way to
// know precisely *when* a row moved to interview/rejection/offer from the
// tracker alone. Rather than guess, "responses this week" is computed as the
// week-over-week increase in each response status's count, compared against
// the byStatus snapshot this same module wrote into *last* week's
// weekly_retro.json (previousByStatus is {} on the very first run, or if a
// status count ever legitimately decreases -- e.g. a row gets corrected --
// the delta for that status floors at 0 rather than going negative).
const RESPONSE_STATUSES = ["interview", "rejection", "offer"];

function aggregateApplications(trackerRows, weekStart, weekEnd, previousByStatus) {
  const prev = previousByStatus || {};
  const byStatus = {};
  for (const row of trackerRows || []) {
    byStatus[row.status] = (byStatus[row.status] || 0) + 1;
  }
  const submittedThisWeek = (trackerRows || [])
    .filter(r => isInWeek(r.date_applied, weekStart, weekEnd)).length;
  const responsesThisWeek = RESPONSE_STATUSES.reduce((sum, status) => {
    const delta = (byStatus[status] || 0) - (prev[status] || 0);
    return sum + Math.max(0, delta);
  }, 0);
  return { submittedThisWeek, responsesThisWeek, byStatus };
}

// ---------------------------------------------------------------------------
// Chores: which chores maintained vs. broke their streak this week, derived
// from completionHistory (same gap-vs-intervalDays logic as chores_store.js's
// computeLongestStreak, reimplemented locally to keep this module
// self-contained and pure).
// ---------------------------------------------------------------------------

function aggregateChoreStreaks(chores, weekStart, weekEnd) {
  const maintained = [];
  const broken = [];
  for (const chore of chores || []) {
    const history = chore.completionHistory || [];
    for (let i = 0; i < history.length; i++) {
      const date = history[i];
      if (!isInWeek(date, weekStart, weekEnd)) continue;
      if (i === 0) {
        // First completion ever recorded -- nothing to compare against, so
        // it can't have broken a streak. Counts as "maintained" (started).
        maintained.push({ name: chore.name, date });
        continue;
      }
      const gapDays = Math.round((parseDateUTC(date) - parseDateUTC(history[i - 1])) / 86400000);
      if (gapDays >= chore.intervalDays) {
        broken.push({ name: chore.name, date });
      } else {
        maintained.push({ name: chore.name, date });
      }
    }
  }
  return { maintained, broken };
}

// ---------------------------------------------------------------------------
// Networking: how many relationship-reminder stages came due this week vs.
// how many of those were actually acknowledged/dismissed (= acted on).
// Reuses the same STAGES/STAGE_OFFSET_DAYS/addDaysStr the Networking tile's
// own due-status computation is built on, plus networkingRowId for the same
// composite contact id, so "due" here means exactly what the tile calls due.
// ---------------------------------------------------------------------------
const { STAGES, STAGE_OFFSET_DAYS, addDaysStr } = require("./networking_reminders_store");
const { networkingRowId } = require("./networking_reader");

function aggregateNetworkingReminders(contacts, remindersData, weekStart, weekEnd) {
  let cameDue = 0;
  let actedOn = 0;
  const reminders = (remindersData && remindersData.reminders) || {};
  for (const contact of contacts || []) {
    if (!contact.date) continue;
    const id = networkingRowId(contact);
    for (const stage of STAGES) {
      const dueDate = addDaysStr(contact.date, STAGE_OFFSET_DAYS[stage]);
      if (!isInWeek(dueDate, weekStart, weekEnd)) continue;
      cameDue += 1;
      const status = reminders[id] && reminders[id][stage];
      if (status === "acknowledged" || status === "dismissed") actedOn += 1;
    }
  }
  return { cameDue, actedOn };
}

// ---------------------------------------------------------------------------
// Job Discovery: rough volume/category trend -- how many candidates (any
// status, since a candidate found this week and already promoted/dismissed
// is still a candidate *found* this week) were found in the window.
// ---------------------------------------------------------------------------

function aggregateJobDiscovery(candidates, weekStart, weekEnd) {
  const inWeek = (candidates || []).filter(c => isInWeek(c.foundAt, weekStart, weekEnd));
  const byCategory = {};
  for (const c of inWeek) {
    byCategory[c.category] = (byCategory[c.category] || 0) + 1;
  }
  return { total: inWeek.length, byCategory };
}

// ---------------------------------------------------------------------------
// Validated store -- data/weekly_retro.json
// ---------------------------------------------------------------------------

function defaultData() {
  return {
    compiledAt: null, weekOf: null, weekEndDate: null, summary: null,
    applications: { submittedThisWeek: 0, responsesThisWeek: 0, byStatus: {} },
    chores: { maintained: [], broken: [] },
    networking: { cameDue: 0, actedOn: 0 },
    jobDiscovery: { total: 0, byCategory: {} },
  };
}

function readWeeklyRetro(filePath) {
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

function requireNumber(value, label) {
  if (typeof value !== "number") {
    throw new Error(`${label} must be a number`);
  }
}

function requireArray(value, label) {
  if (!Array.isArray(value)) {
    throw new Error(`${label} must be an array`);
  }
}

function requirePlainObject(value, label) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${label} must be an object`);
  }
}

function writeWeeklyRetro(filePath, data) {
  if (typeof data.compiledAt !== "string" || data.compiledAt.length === 0) {
    throw new Error("compiledAt must be a non-empty string");
  }
  if (typeof data.weekOf !== "string" || data.weekOf.length === 0) {
    throw new Error("weekOf must be a non-empty string");
  }
  if (typeof data.weekEndDate !== "string" || data.weekEndDate.length === 0) {
    throw new Error("weekEndDate must be a non-empty string");
  }
  if (typeof data.summary !== "string" || data.summary.length === 0) {
    throw new Error("summary must be a non-empty string");
  }
  requirePlainObject(data.applications, "applications");
  requireNumber(data.applications.submittedThisWeek, "applications.submittedThisWeek");
  requireNumber(data.applications.responsesThisWeek, "applications.responsesThisWeek");
  requirePlainObject(data.applications.byStatus, "applications.byStatus");
  requirePlainObject(data.chores, "chores");
  requireArray(data.chores.maintained, "chores.maintained");
  requireArray(data.chores.broken, "chores.broken");
  requirePlainObject(data.networking, "networking");
  requireNumber(data.networking.cameDue, "networking.cameDue");
  requireNumber(data.networking.actedOn, "networking.actedOn");
  requirePlainObject(data.jobDiscovery, "jobDiscovery");
  requireNumber(data.jobDiscovery.total, "jobDiscovery.total");
  requirePlainObject(data.jobDiscovery.byCategory, "jobDiscovery.byCategory");
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

module.exports = {
  readWeeklyRetro, writeWeeklyRetro,
  weekWindowEndingOn, isInWeek,
  aggregateApplications, aggregateChoreStreaks, aggregateNetworkingReminders, aggregateJobDiscovery,
};
