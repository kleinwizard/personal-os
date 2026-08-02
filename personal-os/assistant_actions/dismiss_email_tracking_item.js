const path = require("path");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");
const { readEmailTriage, writeEmailTriage, markSentTrackingStatus, markInboundTrackingStatus } = require("../lib/email_triage_store");

const EMAIL_TRIAGE_PATH = path.join(__dirname, "..", "data", "email_triage.json");
const USAGE = "Usage: node dismiss_email_tracking_item.js <sent|inbound> <id>";

runCli(() => {
  const [kind, id] = parseFixedArgs(process.argv, 2, USAGE);
  if (kind !== "sent" && kind !== "inbound") throw new Error('kind must be "sent" or "inbound"');
  const { available, ...existing } = readEmailTriage(EMAIL_TRIAGE_PATH);
  const data = kind === "sent"
    ? markSentTrackingStatus(existing, id, "dismissed")
    : markInboundTrackingStatus(existing, id, "dismissed");
  writeEmailTriage(EMAIL_TRIAGE_PATH, data);
  console.log(`Dismissed ${kind} tracking item ${id}`);
});
