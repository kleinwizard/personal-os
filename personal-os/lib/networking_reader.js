// personal-os/lib/networking_reader.js
// Plain cross-repo file read of job-search/networking.csv, mirroring
// job_search_reader.js / job_discovery_reader.js (no code import across
// the repo boundary — just a CSV parser copied locally).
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
  "contact_name", "company", "role_title", "date", "channel", "summary",
  "follow_up_needed", "next_step_date", "introduced_by", "introduced_to",
];

function readNetworkingLog(filePath) {
  if (!fs.existsSync(filePath)) {
    return { available: false, contacts: [] };
  }
  try {
    const allRows = parseCsv(fs.readFileSync(filePath, "utf8"));
    const dataRows = allRows.slice(1).filter(cells => cells.length > 1 || cells[0] !== "");
    const contacts = dataRows.map(cells => Object.fromEntries(HEADERS.map((h, i) => [h, cells[i] || ""])));
    return { available: true, contacts };
  } catch (err) {
    return { available: false, contacts: [] };
  }
}

// Composite stable id — the CSV has no id column, so a networking entry is
// identified by (contact_name, company, date), which is unique enough for
// a personal log of one-off conversations.
function networkingRowId(row) {
  return `${row.contact_name}::${row.company}::${row.date}`;
}

module.exports = { readNetworkingLog, networkingRowId };
