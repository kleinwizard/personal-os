const fs = require("fs");
const path = require("path");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");
const { parseCsv, stringifyCsv } = require(path.join(__dirname, "..", "..", "..", "job-search", "job-search", "lib", "csv"));

const NETWORKING_PATH = path.join(__dirname, "..", "..", "..", "job-search", "job-search", "networking.csv");
const HEADERS = ["contact_name", "company", "role_title", "date", "channel", "summary", "follow_up_needed", "next_step_date", "introduced_by", "introduced_to"];
const USAGE = "Usage: node add_networking_contact.js <contact_name> <company> <role_title> <channel> <summary> <introduced_by>";

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

runCli(() => {
  const [contact_name, company, role_title, channel, summary, introduced_by] = parseFixedArgs(process.argv, 6, USAGE);
  const allRows = parseCsv(fs.readFileSync(NETWORKING_PATH, "utf8"));
  const [header, ...dataRows] = allRows;
  const rows = dataRows.filter(cells => cells.length > 1 || cells[0] !== "");
  const fieldValues = {
    contact_name, company, role_title, date: todayStr(), channel, summary,
    follow_up_needed: "false", next_step_date: "", introduced_by, introduced_to: "",
  };
  const newRow = HEADERS.map(h => fieldValues[h] || "");
  fs.writeFileSync(NETWORKING_PATH, stringifyCsv([header, ...rows, newRow]));
  console.log(`Logged networking contact: ${contact_name} (${company})`);
});
