// personal-os/lib/email_triage_store.js
const fs = require("fs");

const VALID_SENT_STATUS = new Set(["awaiting_reply", "needs_acknowledgment", "acknowledged", "dismissed"]);
const VALID_INBOUND_STATUS = new Set(["awaiting_response", "needs_acknowledgment", "acknowledged", "dismissed"]);

const SENT_FIRST_REMINDER_DAYS = 3;
const INBOUND_FIRST_REMINDER_DAYS = 2;

function defaultData() {
  return {
    lastScanAt: null,
    lastJudgmentAt: null,
    summary: { headline: "", topItems: [], generatedAt: null },
    sentTracking: [],
    inboundTracking: [],
  };
}

function readEmailTriage(filePath) {
  if (!fs.existsSync(filePath)) {
    return { available: false, ...defaultData() };
  }
  try {
    const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return { available: true, ...data };
  } catch (err) {
    return { available: false, ...defaultData() };
  }
}

function validateSentItem(item, index) {
  for (const field of ["id", "threadId", "to", "subject", "sentAt", "gmailLink", "status"]) {
    if (typeof item[field] !== "string" || item[field].length === 0) {
      throw new Error(`sentTracking[${index}]: missing or empty field "${field}"`);
    }
  }
  if (!VALID_SENT_STATUS.has(item.status)) {
    throw new Error(`sentTracking[${index}]: invalid sent status "${item.status}"`);
  }
}

function validateInboundItem(item, index) {
  for (const field of ["id", "threadId", "from", "subject", "receivedAt", "gmailLink", "status"]) {
    if (typeof item[field] !== "string" || item[field].length === 0) {
      throw new Error(`inboundTracking[${index}]: missing or empty field "${field}"`);
    }
  }
  if (!VALID_INBOUND_STATUS.has(item.status)) {
    throw new Error(`inboundTracking[${index}]: invalid inbound status "${item.status}"`);
  }
}

function writeEmailTriage(filePath, data) {
  if (!Array.isArray(data.sentTracking) || !Array.isArray(data.inboundTracking)) {
    throw new Error("sentTracking and inboundTracking must be arrays");
  }
  data.sentTracking.forEach(validateSentItem);
  data.inboundTracking.forEach(validateInboundItem);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

function addSentTrackingItem(data, { threadId, to, subject, sentAt, gmailLink }) {
  if (data.sentTracking.some(i => i.threadId === threadId)) {
    return { data, added: false };
  }
  const item = {
    id: `sent-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    threadId, to, subject, sentAt, gmailLink,
    status: "awaiting_reply",
  };
  return { data: { ...data, sentTracking: [...data.sentTracking, item] }, added: true };
}

function addInboundTrackingItem(data, { threadId, from, subject, receivedAt, gmailLink }) {
  if (data.inboundTracking.some(i => i.threadId === threadId)) {
    return { data, added: false };
  }
  const item = {
    id: `inbound-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    threadId, from, subject, receivedAt, gmailLink,
    status: "awaiting_response",
  };
  return { data: { ...data, inboundTracking: [...data.inboundTracking, item] }, added: true };
}

function markSentTrackingStatus(data, id, status) {
  if (!VALID_SENT_STATUS.has(status)) {
    throw new Error(`invalid status: ${status}`);
  }
  const item = data.sentTracking.find(i => i.id === id);
  if (!item) {
    throw new Error(`sent tracking item not found: ${id}`);
  }
  return { ...data, sentTracking: data.sentTracking.map(i => (i.id === id ? { ...i, status } : i)) };
}

function markInboundTrackingStatus(data, id, status) {
  if (!VALID_INBOUND_STATUS.has(status)) {
    throw new Error(`invalid status: ${status}`);
  }
  const item = data.inboundTracking.find(i => i.id === id);
  if (!item) {
    throw new Error(`inbound tracking item not found: ${id}`);
  }
  return { ...data, inboundTracking: data.inboundTracking.map(i => (i.id === id ? { ...i, status } : i)) };
}

function setSummary(data, { headline, topItems, generatedAt }) {
  return { ...data, summary: { headline, topItems, generatedAt } };
}

function parseDateUTC(str) {
  // Tolerate both plain "YYYY-MM-DD" and full ISO timestamps like
  // "2026-07-22T20:49:05Z" (the scan agent's sentAt/receivedAt values aren't
  // schema-enforced to a single shape) — always take just the date portion.
  const datePart = str.slice(0, 10);
  const [y, m, d] = datePart.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function diffDays(laterStr, earlierStr) {
  return Math.round((parseDateUTC(laterStr) - parseDateUTC(earlierStr)) / 86400000);
}

function computeNeedsAttention(data, today) {
  const sentCount = data.sentTracking.filter(item => {
    if (item.status === "needs_acknowledgment") return true;
    if (item.status === "awaiting_reply") return diffDays(today, item.sentAt) >= SENT_FIRST_REMINDER_DAYS;
    return false;
  }).length;
  const inboundCount = data.inboundTracking.filter(item => {
    if (item.status === "needs_acknowledgment") return true;
    if (item.status === "awaiting_response") return diffDays(today, item.receivedAt) >= INBOUND_FIRST_REMINDER_DAYS;
    return false;
  }).length;
  return sentCount + inboundCount;
}

module.exports = {
  VALID_SENT_STATUS, VALID_INBOUND_STATUS,
  readEmailTriage, writeEmailTriage,
  addSentTrackingItem, addInboundTrackingItem,
  markSentTrackingStatus, markInboundTrackingStatus,
  setSummary, computeNeedsAttention,
};
