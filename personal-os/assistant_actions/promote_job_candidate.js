const path = require("path");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");
const { readCandidates, writeCandidates, markCandidateStatus } = require(path.join(__dirname, "..", "..", "..", "job-search", "job-search", "lib", "candidates_store"));
const { HEADERS, readTracker, writeTracker } = require(path.join(__dirname, "..", "..", "..", "job-search", "job-search", "lib", "tracker_io"));

const CANDIDATES_PATH = path.join(__dirname, "..", "..", "..", "job-search", "job-search", "candidates.json");
const TRACKER_PATH = path.join(__dirname, "..", "..", "..", "job-search", "job-search", "tracker.csv");
const USAGE = "Usage: node promote_job_candidate.js <candidateId>";

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

runCli(() => {
  const [id] = parseFixedArgs(process.argv, 1, USAGE);
  const candData = readCandidates(CANDIDATES_PATH);
  const candidate = candData.candidates.find(c => c.id === id);
  if (!candidate) throw new Error(`No candidate found with id: ${id}`);

  const trackerRow = Object.fromEntries(HEADERS.map(h => [h, ""]));
  trackerRow.company = candidate.company;
  trackerRow.role = candidate.role;
  trackerRow.url = candidate.url;
  trackerRow.category = candidate.category;
  trackerRow.status = "to_apply";
  trackerRow.date_added = todayStr();

  const trackerRecords = readTracker(TRACKER_PATH);
  trackerRecords.push(trackerRow);
  writeTracker(TRACKER_PATH, trackerRecords);

  const updated = markCandidateStatus({ candidates: candData.candidates }, id, "promoted");
  writeCandidates(CANDIDATES_PATH, updated);
  console.log(`Promoted ${candidate.company} — ${candidate.role} to tracker.csv`);
});
