// personal-os/update_email_triage.js
const fs = require("fs");
const path = require("path");
const {
  readEmailTriage, writeEmailTriage, addSentTrackingItem, addInboundTrackingItem,
  markSentTrackingStatus, markInboundTrackingStatus, setSummary,
} = require("./lib/email_triage_store");

const DEFAULT_PATH = path.join(__dirname, "data", "email_triage.json");

function nowIso() {
  return new Date().toISOString();
}

function readPayload(filePath) {
  if (!filePath || filePath.startsWith("-")) {
    throw new Error("payload file path is required and must not look like a flag");
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function parseArgs(argv) {
  const args = argv.slice(2);
  const fileFlagIdx = args.indexOf("--file");
  let filePath = DEFAULT_PATH;
  if (fileFlagIdx !== -1) {
    const value = args[fileFlagIdx + 1];
    if (!value || value.startsWith("-")) {
      throw new Error("--file requires a path argument");
    }
    filePath = value;
    args.splice(fileFlagIdx, 2);
  }
  const [verb, ...rest] = args;
  for (const value of rest) {
    if (typeof value === "string" && value.startsWith("-")) {
      throw new Error(`flag-like positional argument not allowed: ${value}`);
    }
  }
  return { verb, rest, filePath };
}

const USAGE = `Usage:
  node update_email_triage.js mark-sent-tracked <threadId> <payloadFilePath> [--file <path>]
  node update_email_triage.js mark-inbound-tracked <threadId> <payloadFilePath> [--file <path>]
  node update_email_triage.js mark-reply-detected <sentTrackingId> [--file <path>]
  node update_email_triage.js mark-response-detected <inboundTrackingId> [--file <path>]
  node update_email_triage.js set-summary <payloadFilePath> [--file <path>]`;

function main() {
  let parsed;
  try {
    parsed = parseArgs(process.argv);
  } catch (err) {
    console.error(err.message);
    console.error(USAGE);
    process.exit(1);
  }
  const { verb, rest, filePath } = parsed;

  try {
    const existing = readEmailTriage(filePath);
    let data = {
      lastScanAt: existing.lastScanAt, lastJudgmentAt: existing.lastJudgmentAt,
      summary: existing.summary, sentTracking: existing.sentTracking, inboundTracking: existing.inboundTracking,
    };

    if (verb === "mark-sent-tracked") {
      if (rest.length !== 2) throw new Error(`expected exactly 2 arguments (threadId, payloadFilePath), got ${rest.length}`);
      const [threadId, payloadPath] = rest;
      const payload = readPayload(payloadPath);
      const { data: updated, added } = addSentTrackingItem(data, { threadId, ...payload });
      data = { ...updated, lastJudgmentAt: nowIso() };
      writeEmailTriage(filePath, data);
      console.log(added ? `Tracked sent thread: ${threadId}` : `Already tracked (skipped duplicate): ${threadId}`);
    } else if (verb === "mark-inbound-tracked") {
      if (rest.length !== 2) throw new Error(`expected exactly 2 arguments (threadId, payloadFilePath), got ${rest.length}`);
      const [threadId, payloadPath] = rest;
      const payload = readPayload(payloadPath);
      const { data: updated, added } = addInboundTrackingItem(data, { threadId, ...payload });
      data = { ...updated, lastJudgmentAt: nowIso() };
      writeEmailTriage(filePath, data);
      console.log(added ? `Tracked inbound thread: ${threadId}` : `Already tracked (skipped duplicate): ${threadId}`);
    } else if (verb === "mark-reply-detected") {
      if (rest.length !== 1) throw new Error(`expected exactly 1 argument (sentTrackingId), got ${rest.length}`);
      const [id] = rest;
      const item = data.sentTracking.find(i => i.id === id);
      if (!item) throw new Error(`sent tracking item not found: ${id}`);
      if (item.status !== "awaiting_reply") {
        console.log(`No-op: ${id} is not currently awaiting_reply (status: ${item.status})`);
      } else {
        data = { ...markSentTrackingStatus(data, id, "needs_acknowledgment"), lastScanAt: nowIso() };
        writeEmailTriage(filePath, data);
        console.log(`Marked reply detected: ${id}`);
      }
    } else if (verb === "mark-response-detected") {
      if (rest.length !== 1) throw new Error(`expected exactly 1 argument (inboundTrackingId), got ${rest.length}`);
      const [id] = rest;
      const item = data.inboundTracking.find(i => i.id === id);
      if (!item) throw new Error(`inbound tracking item not found: ${id}`);
      if (item.status !== "awaiting_response") {
        console.log(`No-op: ${id} is not currently awaiting_response (status: ${item.status})`);
      } else {
        data = { ...markInboundTrackingStatus(data, id, "needs_acknowledgment"), lastScanAt: nowIso() };
        writeEmailTriage(filePath, data);
        console.log(`Marked response detected: ${id}`);
      }
    } else if (verb === "set-summary") {
      if (rest.length !== 1) throw new Error(`expected exactly 1 argument (payloadFilePath), got ${rest.length}`);
      const [payloadPath] = rest;
      const payload = readPayload(payloadPath);
      data = { ...setSummary(data, payload), lastJudgmentAt: nowIso() };
      writeEmailTriage(filePath, data);
      console.log("Summary updated");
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
