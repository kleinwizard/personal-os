const path = require("path");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");
const { readEmailTriage } = require("../lib/email_triage_store");

const EMAIL_TRIAGE_PATH = path.join(__dirname, "..", "data", "email_triage.json");
const USAGE = "Usage: node get_email_triage_summary.js";

runCli(() => {
  parseFixedArgs(process.argv, 0, USAGE);
  console.log(JSON.stringify(readEmailTriage(EMAIL_TRIAGE_PATH), null, 2));
});
