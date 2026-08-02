const path = require("path");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");
const { readJobSearchSummary } = require("../lib/job_search_reader");

const TRACKER_PATH = path.join(__dirname, "..", "..", "..", "job-search", "job-search", "tracker.csv");
const USAGE = "Usage: node get_job_pipeline_status.js";

runCli(() => {
  parseFixedArgs(process.argv, 0, USAGE);
  console.log(JSON.stringify(readJobSearchSummary(TRACKER_PATH), null, 2));
});
