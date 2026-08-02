const path = require("path");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");
const { readCandidates } = require(path.join(__dirname, "..", "..", "..", "job-search", "job-search", "lib", "candidates_store"));

const CANDIDATES_PATH = path.join(__dirname, "..", "..", "..", "job-search", "job-search", "candidates.json");
const USAGE = "Usage: node get_job_discovery_candidates.js";

runCli(() => {
  parseFixedArgs(process.argv, 0, USAGE);
  console.log(JSON.stringify(readCandidates(CANDIDATES_PATH), null, 2));
});
