// personal-os/lib/networking_reminders_store.js
//
// Tracks acknowledge/dismiss state for the 4 independent relationship-
// maintenance reminder stages per networking contact, keyed by a stable
// composite id (see lib/networking_reader.js's networkingRowId). The CSV
// schema (job-search/networking.csv) only has a single follow_up_needed
// boolean, which can't represent "thank-you acked, but 2-week still open" —
// hence this separate local store, mirroring chores_store.js/
// email_triage_store.js conventions (pure functions, due-status computed
// at read time, not persisted).
const fs = require("fs");

const STAGES = ["thankYou", "twoWeek", "oneMonth", "sixMonth"];

// Assumption: thank-you follow-up defaults to 2 days after the conversation
// (a sensible "send it while it's fresh" window — flagged as an assumption,
// not something Aiden specified). The longer-term stages are as specified.
const STAGE_OFFSET_DAYS = {
  thankYou: 2,
  twoWeek: 14,
  oneMonth: 30,
  sixMonth: 182,
};

const VALID_ACK_STATUS = new Set(["acknowledged", "dismissed"]);

function defaultData() {
  return { reminders: {}, annotations: {} };
}

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readNetworkingReminders(filePath) {
  if (!fs.existsSync(filePath)) {
    return defaultData();
  }
  try {
    const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (!isPlainObject(data.reminders)) {
      return defaultData();
    }
    const annotations = isPlainObject(data.annotations) ? data.annotations : {};
    return { reminders: data.reminders, annotations };
  } catch (err) {
    return defaultData();
  }
}

// Best-effort, informational recheck notes surfaced by the networking recheck
// (piggybacked on the daily Morning Brief compile — see
// scripts/morning_brief_compile_prompt.txt). Kept as a separate top-level key
// from `reminders` (acknowledge/dismiss status) so an annotation never has to
// be threaded through the status validation, and so it can be cleared
// independently once a stage is resolved (see setStageStatus below).
function writeNetworkingReminders(filePath, data) {
  if (!isPlainObject(data.reminders)) {
    throw new Error("reminders must be an object keyed by contact id");
  }
  for (const [id, stageMap] of Object.entries(data.reminders)) {
    for (const [stage, status] of Object.entries(stageMap)) {
      if (!STAGES.includes(stage)) {
        throw new Error(`reminders[${id}]: unknown stage "${stage}"`);
      }
      if (!VALID_ACK_STATUS.has(status)) {
        throw new Error(`reminders[${id}][${stage}]: invalid status "${status}"`);
      }
    }
  }
  const annotations = data.annotations || {};
  if (!isPlainObject(annotations)) {
    throw new Error("annotations must be an object keyed by contact id");
  }
  for (const [id, stageMap] of Object.entries(annotations)) {
    if (!isPlainObject(stageMap)) {
      throw new Error(`annotations[${id}]: must be an object keyed by stage`);
    }
    for (const [stage, entry] of Object.entries(stageMap)) {
      if (!STAGES.includes(stage)) {
        throw new Error(`annotations[${id}]: unknown stage "${stage}"`);
      }
      if (!isPlainObject(entry) || typeof entry.note !== "string" || entry.note.length === 0) {
        throw new Error(`annotations[${id}][${stage}]: note must be a non-empty string`);
      }
      if (typeof entry.checkedAt !== "string" || entry.checkedAt.length === 0) {
        throw new Error(`annotations[${id}][${stage}]: checkedAt must be a non-empty string`);
      }
    }
  }
  fs.writeFileSync(filePath, JSON.stringify({ reminders: data.reminders, annotations }, null, 2));
}

function setStageStatus(data, id, stage, status) {
  if (!STAGES.includes(stage)) {
    throw new Error(`unknown reminder stage: ${stage}`);
  }
  if (!VALID_ACK_STATUS.has(status)) {
    throw new Error(`invalid reminder status: ${status}`);
  }
  const existing = data.reminders[id] || {};
  const withStatus = { ...data, reminders: { ...data.reminders, [id]: { ...existing, [stage]: status } } };
  // A resolved stage (acknowledged/dismissed) makes any prior "may have
  // changed companies" annotation moot — clear it rather than leaving a stale
  // note attached to a reminder Aiden already dealt with.
  return clearStageAnnotation(withStatus, id, stage);
}

function setStageAnnotation(data, id, stage, note, checkedAt) {
  if (!STAGES.includes(stage)) {
    throw new Error(`unknown reminder stage: ${stage}`);
  }
  if (typeof note !== "string" || note.length === 0) {
    throw new Error("note must be a non-empty string");
  }
  if (typeof checkedAt !== "string" || checkedAt.length === 0) {
    throw new Error("checkedAt must be a non-empty string");
  }
  const existingAnnotations = data.annotations || {};
  const existingForId = existingAnnotations[id] || {};
  return {
    ...data,
    annotations: { ...existingAnnotations, [id]: { ...existingForId, [stage]: { note, checkedAt } } },
  };
}

function clearStageAnnotation(data, id, stage) {
  const existingAnnotations = data.annotations || {};
  if (!existingAnnotations[id] || !existingAnnotations[id][stage]) {
    return data;
  }
  const { [stage]: _removed, ...restStages } = existingAnnotations[id];
  const nextAnnotations = { ...existingAnnotations };
  if (Object.keys(restStages).length === 0) {
    delete nextAnnotations[id];
  } else {
    nextAnnotations[id] = restStages;
  }
  return { ...data, annotations: nextAnnotations };
}

// Returns the { note, checkedAt } annotation for one contact/stage, or null.
function getStageAnnotation(remindersData, id, stage) {
  const forId = remindersData.annotations && remindersData.annotations[id];
  return (forId && forId[stage]) || null;
}

function parseDateUTC(str) {
  const [y, m, d] = str.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function addDaysStr(dateStr, days) {
  const t = parseDateUTC(dateStr) + days * 86400000;
  const d = new Date(t);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

// Returns "acknowledged" | "dismissed" | "due" | "not_yet_due" for one stage.
function computeStageStatus(conversationDate, stage, today, ackStatus) {
  if (ackStatus === "acknowledged" || ackStatus === "dismissed") {
    return ackStatus;
  }
  const dueDate = addDaysStr(conversationDate, STAGE_OFFSET_DAYS[stage]);
  return today >= dueDate ? "due" : "not_yet_due";
}

// Returns { thankYou, twoWeek, oneMonth, sixMonth } stage statuses for one contact.
function computeReminderStatus(contactRow, id, remindersData, today) {
  const stageMap = remindersData.reminders[id] || {};
  const stages = {};
  for (const stage of STAGES) {
    stages[stage] = computeStageStatus(contactRow.date, stage, today, stageMap[stage]);
  }
  return stages;
}

module.exports = {
  STAGES, STAGE_OFFSET_DAYS,
  readNetworkingReminders, writeNetworkingReminders, setStageStatus, computeReminderStatus, addDaysStr,
  setStageAnnotation, clearStageAnnotation, getStageAnnotation,
};
