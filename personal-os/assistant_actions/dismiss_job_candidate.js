const path = require("path");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");
const { readCandidates, writeCandidates, markCandidateStatus } = require(path.join(__dirname, "..", "..", "..", "job-search", "job-search", "lib", "candidates_store"));

const CANDIDATES_PATH = path.join(__dirname, "..", "..", "..", "job-search", "job-search", "candidates.json");
const USAGE = "Usage: node dismiss_job_candidate.js <candidateId>";

runCli(() => {
  const [id] = parseFixedArgs(process.argv, 1, USAGE);
  const existing = readCandidates(CANDIDATES_PATH);
  const data = markCandidateStatus({ candidates: existing.candidates }, id, "dismissed");
  writeCandidates(CANDIDATES_PATH, data);
  console.log(`Dismissed candidate ${id}`);
});
