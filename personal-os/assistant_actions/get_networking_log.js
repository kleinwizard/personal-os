const fs = require("fs");
const path = require("path");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");
const { parseCsv } = require(path.join(__dirname, "..", "..", "..", "job-search", "job-search", "lib", "csv"));

const NETWORKING_PATH = path.join(__dirname, "..", "..", "..", "job-search", "job-search", "networking.csv");
const HEADERS = ["contact_name", "company", "role_title", "date", "channel", "summary", "follow_up_needed", "next_step_date", "introduced_by", "introduced_to"];
const USAGE = "Usage: node get_networking_log.js";

runCli(() => {
  parseFixedArgs(process.argv, 0, USAGE);
  if (!fs.existsSync(NETWORKING_PATH)) {
    console.log(JSON.stringify([]));
    return;
  }
  const allRows = parseCsv(fs.readFileSync(NETWORKING_PATH, "utf8"));
  const rows = allRows.slice(1).filter(cells => cells.length > 1 || cells[0] !== "");
  const records = rows.map(cells => Object.fromEntries(HEADERS.map((h, i) => [h, cells[i] || ""])));
  console.log(JSON.stringify(records, null, 2));
});
