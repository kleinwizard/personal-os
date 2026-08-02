// personal-os/update_networking_reminders.js
//
// CLI for the networking relationship-reminder recheck. Two verbs:
//   list-due       — read-only, prints every currently-due reminder stage as
//                     JSON so a scheduled agent can decide what to WebSearch.
//   annotate-stage — attach a short, informational "may have changed" style
//                     note to one contact/stage. Never touches acknowledge/
//                     dismiss status and never blocks or auto-updates
//                     anything — annotations are surfaced to Aiden, who
//                     decides what to do with them.
const fs = require("fs");
const path = require("path");
const { readNetworkingLog, networkingRowId } = require("./lib/networking_reader");
const {
  STAGES, readNetworkingReminders, writeNetworkingReminders, computeReminderStatus, setStageAnnotation,
} = require("./lib/networking_reminders_store");

const JOB_SEARCH_REPO_DIR = path.join(__dirname, "..", "..", "job-search", "job-search");
const DEFAULT_CSV_PATH = path.join(JOB_SEARCH_REPO_DIR, "networking.csv");
const DEFAULT_REMINDERS_PATH = path.join(__dirname, "data", "networking_reminders.json");

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function readPayload(filePath) {
  if (!filePath || filePath.startsWith("-")) {
    throw new Error("payload file path is required and must not look like a flag");
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function parseArgs(argv) {
  const args = argv.slice(2);

  const csvFlagIdx = args.indexOf("--csv");
  let csvPath = DEFAULT_CSV_PATH;
  if (csvFlagIdx !== -1) {
    const value = args[csvFlagIdx + 1];
    if (!value || value.startsWith("-")) throw new Error("--csv requires a path argument");
    csvPath = value;
    args.splice(csvFlagIdx, 2);
  }

  const fileFlagIdx = args.indexOf("--file");
  let filePath = DEFAULT_REMINDERS_PATH;
  if (fileFlagIdx !== -1) {
    const value = args[fileFlagIdx + 1];
    if (!value || value.startsWith("-")) throw new Error("--file requires a path argument");
    filePath = value;
    args.splice(fileFlagIdx, 2);
  }

  const [verb, ...rest] = args;
  for (const value of rest) {
    if (typeof value === "string" && value.startsWith("-")) {
      throw new Error(`flag-like positional argument not allowed: ${value}`);
    }
  }
  return { verb, rest, filePath, csvPath };
}

const USAGE = `Usage:
  node update_networking_reminders.js list-due [--file <path>] [--csv <path>]
  node update_networking_reminders.js annotate-stage <id> <stage> <payloadFilePath> [--file <path>]`;

function main() {
  let parsed;
  try {
    parsed = parseArgs(process.argv);
  } catch (err) {
    console.error(err.message);
    console.error(USAGE);
    process.exit(1);
  }
  const { verb, rest, filePath, csvPath } = parsed;

  try {
    if (verb === "list-due") {
      if (rest.length !== 0) {
        throw new Error(`list-due takes no positional arguments, got ${rest.length}`);
      }
      const log = readNetworkingLog(csvPath);
      const reminders = readNetworkingReminders(filePath);
      const today = todayStr();
      const due = [];
      if (log.available) {
        for (const row of log.contacts) {
          const id = networkingRowId(row);
          const stages = computeReminderStatus(row, id, reminders, today);
          for (const stage of STAGES) {
            if (stages[stage] === "due") {
              due.push({ id, stage, contact_name: row.contact_name, company: row.company, date: row.date });
            }
          }
        }
      }
      console.log(JSON.stringify({ due }, null, 2));
    } else if (verb === "annotate-stage") {
      if (rest.length !== 3) {
        throw new Error(`expected exactly 3 arguments (id, stage, payloadFilePath), got ${rest.length}`);
      }
      const [id, stage, payloadPath] = rest;
      if (!STAGES.includes(stage)) {
        throw new Error(`unknown reminder stage: ${stage}`);
      }
      const payload = readPayload(payloadPath);
      if (typeof payload.note !== "string" || payload.note.length === 0) {
        throw new Error("payload must include a non-empty 'note' string");
      }
      const checkedAt = typeof payload.checkedAt === "string" && payload.checkedAt ? payload.checkedAt : todayStr();
      const existing = readNetworkingReminders(filePath);
      const updated = setStageAnnotation(existing, id, stage, payload.note, checkedAt);
      writeNetworkingReminders(filePath, updated);
      console.log(`Annotated ${id} / ${stage}`);
    } else {
      throw new Error(`unknown verb: ${verb}`);
    }
  } catch (err) {
    console.error(err.message);
    console.error(USAGE);
    process.exit(1);
  }
}

main();
