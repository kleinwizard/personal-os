// personal-os/lib/job_search_reader.js
const fs = require("fs");

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  const len = text.length;
  while (i < len) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQuotes = false; i += 1; continue;
      }
      field += c; i += 1; continue;
    }
    if (c === '"') { inQuotes = true; i += 1; continue; }
    if (c === ",") { row.push(field); field = ""; i += 1; continue; }
    if (c === "\r") { i += 1; continue; }
    if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; i += 1; continue; }
    field += c; i += 1;
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
}

const HEADERS = [
  "company", "role", "url", "platform", "category", "status",
  "date_added", "date_applied", "resume_file", "cover_letter_file", "notes",
];

const INACTIVE_STATUSES = new Set(["closed", "rejected"]);

// Follow-up staleness — reimplemented here (rather than requiring
// job-search's lib/business_days.js across the repo boundary) to keep this
// reader a plain cross-repo *file* read, matching job_discovery_reader.js.
// Mirrors job-search/lib/business_days.js and find_stale_submissions.js.
const STALE_THRESHOLD_BUSINESS_DAYS = 10;

function isWeekend(date) {
  const day = date.getUTCDay();
  return day === 0 || day === 6;
}

function businessDaysSince(dateStr, todayStr) {
  const start = new Date(`${dateStr}T00:00:00Z`);
  const end = new Date(`${todayStr}T00:00:00Z`);
  let count = 0;
  const cursor = new Date(start.getTime());
  while (cursor.getTime() < end.getTime()) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    if (cursor.getTime() <= end.getTime() && !isWeekend(cursor)) {
      count += 1;
    }
  }
  return count;
}

function todayStr() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function decorateStale(row, today) {
  if (row.status !== "submitted" || !row.date_applied) {
    return { ...row, businessDaysSinceApplied: null, stale: false };
  }
  const businessDays = businessDaysSince(row.date_applied, today);
  return { ...row, businessDaysSinceApplied: businessDays, stale: businessDays >= STALE_THRESHOLD_BUSINESS_DAYS };
}

function readJobSearchSummary(trackerPath, today = todayStr()) {
  if (!fs.existsSync(trackerPath)) {
    return { available: false, totalActive: 0, byStatus: {}, rows: [] };
  }
  const allRows = parseCsv(fs.readFileSync(trackerPath, "utf8"));
  const dataRows = allRows.slice(1).filter(cells => cells.length > 1 || cells[0] !== "");
  const rows = dataRows
    .map(cells => Object.fromEntries(HEADERS.map((h, i) => [h, cells[i] || ""])))
    .map(row => decorateStale(row, today));

  const byStatus = {};
  let totalActive = 0;
  for (const row of rows) {
    byStatus[row.status] = (byStatus[row.status] || 0) + 1;
    if (!INACTIVE_STATUSES.has(row.status)) totalActive += 1;
  }

  return { available: true, totalActive, byStatus, rows };
}

module.exports = { readJobSearchSummary, businessDaysSince, STALE_THRESHOLD_BUSINESS_DAYS };
