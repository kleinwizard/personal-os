// personal-os/assistant_actions/get_correlations.js
//
// Read-only assistant action surfacing the cross-tile correlation between
// Job Discovery's "new" candidates and Aiden's Networking contact list --
// same pure matcher (lib/correlations.js) the dashboard's /api/correlations
// endpoint uses, but reading job-search's files directly the same way the
// other get_*.js actions do (cross-repo file reads, no server dependency).
const fs = require("fs");
const path = require("path");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");
const { readCandidates } = require(path.join(__dirname, "..", "..", "..", "job-search", "job-search", "lib", "candidates_store"));
const { parseCsv } = require(path.join(__dirname, "..", "..", "..", "job-search", "job-search", "lib", "csv"));
const { findCorrelations } = require("../lib/correlations");

const CANDIDATES_PATH = path.join(__dirname, "..", "..", "..", "job-search", "job-search", "candidates.json");
const NETWORKING_PATH = path.join(__dirname, "..", "..", "..", "job-search", "job-search", "networking.csv");
const HEADERS = ["contact_name", "company", "role_title", "date", "channel", "summary", "follow_up_needed", "next_step_date", "introduced_by", "introduced_to"];
const USAGE = "Usage: node get_correlations.js";

function readContacts() {
  if (!fs.existsSync(NETWORKING_PATH)) return [];
  const allRows = parseCsv(fs.readFileSync(NETWORKING_PATH, "utf8"));
  const rows = allRows.slice(1).filter(cells => cells.length > 1 || cells[0] !== "");
  return rows.map(cells => Object.fromEntries(HEADERS.map((h, i) => [h, cells[i] || ""])));
}

runCli(() => {
  parseFixedArgs(process.argv, 0, USAGE);
  const candidatesData = readCandidates(CANDIDATES_PATH);
  const contacts = readContacts();
  const matches = findCorrelations(candidatesData.candidates || [], contacts);
  console.log(JSON.stringify(matches, null, 2));
});
