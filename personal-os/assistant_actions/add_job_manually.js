const path = require("path");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");
const { HEADERS, readTracker, writeTracker } = require(path.join(__dirname, "..", "..", "..", "job-search", "job-search", "lib", "tracker_io"));

const TRACKER_PATH = path.join(__dirname, "..", "..", "..", "job-search", "job-search", "tracker.csv");
const USAGE = "Usage: node add_job_manually.js <company> <role> <url> <category>";

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

runCli(() => {
  const [company, role, url, category] = parseFixedArgs(process.argv, 4, USAGE);
  const row = Object.fromEntries(HEADERS.map(h => [h, ""]));
  row.company = company;
  row.role = role;
  row.url = url;
  row.category = category;
  row.status = "to_apply";
  row.date_added = todayStr();
  const records = readTracker(TRACKER_PATH);
  records.push(row);
  writeTracker(TRACKER_PATH, records);
  console.log(`Added ${company} — ${role} to tracker.csv`);
});
