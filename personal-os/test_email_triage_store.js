const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  readEmailTriage, writeEmailTriage, addSentTrackingItem, addInboundTrackingItem,
  markSentTrackingStatus, markInboundTrackingStatus, setSummary, computeNeedsAttention,
  VALID_SENT_STATUS, VALID_INBOUND_STATUS,
} = require("./lib/email_triage_store");

const TMP = path.join(os.tmpdir(), `email_triage_store_test_${Date.now()}.json`);

function defaultShape() {
  return {
    lastScanAt: null, lastJudgmentAt: null,
    summary: { headline: "", topItems: [], generatedAt: null },
    sentTracking: [], inboundTracking: [],
  };
}

function testReadReturnsUnavailableWhenMissing() {
  if (fs.existsSync(TMP)) fs.unlinkSync(TMP);
  const data = readEmailTriage(TMP);
  assert.strictEqual(data.available, false);
  assert.deepStrictEqual(data.sentTracking, []);
  assert.deepStrictEqual(data.inboundTracking, []);
  console.log("PASS: testReadReturnsUnavailableWhenMissing");
}

function testReadReturnsUnavailableOnCorruptJson() {
  fs.writeFileSync(TMP, "{not valid json");
  const data = readEmailTriage(TMP);
  assert.strictEqual(data.available, false);
  console.log("PASS: testReadReturnsUnavailableOnCorruptJson");
}

function testWriteThenReadRoundTrip() {
  const payload = defaultShape();
  writeEmailTriage(TMP, payload);
  const reread = readEmailTriage(TMP);
  assert.strictEqual(reread.available, true);
  assert.deepStrictEqual(reread.sentTracking, []);
  console.log("PASS: testWriteThenReadRoundTrip");
}

function testWriteThrowsOnInvalidSentStatus() {
  const payload = defaultShape();
  payload.sentTracking = [{ id: "s1", threadId: "t1", to: "x@corp.com", subject: "Hi", sentAt: "2026-07-20", gmailLink: "https://mail.google.com/x", status: "bogus" }];
  assert.throws(() => writeEmailTriage(TMP, payload), /invalid sent status/);
  console.log("PASS: testWriteThrowsOnInvalidSentStatus");
}

function testWriteThrowsOnInvalidInboundStatus() {
  const payload = defaultShape();
  payload.inboundTracking = [{ id: "i1", threadId: "t1", from: "x@corp.com", subject: "Hi", receivedAt: "2026-07-20", gmailLink: "https://mail.google.com/x", status: "bogus" }];
  assert.throws(() => writeEmailTriage(TMP, payload), /invalid inbound status/);
  console.log("PASS: testWriteThrowsOnInvalidInboundStatus");
}

function testAddSentTrackingItemAppendsAndDedups() {
  let data = defaultShape();
  const first = addSentTrackingItem(data, { threadId: "t1", to: "x@corp.com", subject: "Hi", sentAt: "2026-07-20", gmailLink: "https://mail.google.com/x" });
  assert.strictEqual(first.added, true);
  assert.strictEqual(first.data.sentTracking.length, 1);
  assert.strictEqual(first.data.sentTracking[0].status, "awaiting_reply");
  assert(first.data.sentTracking[0].id, "should have generated an id");
  const dup = addSentTrackingItem(first.data, { threadId: "t1", to: "x@corp.com", subject: "Hi", sentAt: "2026-07-20", gmailLink: "https://mail.google.com/x" });
  assert.strictEqual(dup.added, false);
  assert.strictEqual(dup.data.sentTracking.length, 1);
  console.log("PASS: testAddSentTrackingItemAppendsAndDedups");
}

function testAddInboundTrackingItemAppendsAndDedups() {
  let data = defaultShape();
  const first = addInboundTrackingItem(data, { threadId: "t2", from: "y@corp.com", subject: "Re: Hi", receivedAt: "2026-07-20", gmailLink: "https://mail.google.com/y" });
  assert.strictEqual(first.added, true);
  assert.strictEqual(first.data.inboundTracking[0].status, "awaiting_response");
  const dup = addInboundTrackingItem(first.data, { threadId: "t2", from: "y@corp.com", subject: "Re: Hi", receivedAt: "2026-07-20", gmailLink: "https://mail.google.com/y" });
  assert.strictEqual(dup.added, false);
  console.log("PASS: testAddInboundTrackingItemAppendsAndDedups");
}

function testMarkSentTrackingStatus() {
  let data = defaultShape();
  data = addSentTrackingItem(data, { threadId: "t1", to: "x@corp.com", subject: "Hi", sentAt: "2026-07-20", gmailLink: "https://mail.google.com/x" }).data;
  const id = data.sentTracking[0].id;
  data = markSentTrackingStatus(data, id, "needs_acknowledgment");
  assert.strictEqual(data.sentTracking[0].status, "needs_acknowledgment");
  console.log("PASS: testMarkSentTrackingStatus");
}

function testMarkSentTrackingStatusThrowsOnUnknownId() {
  assert.throws(() => markSentTrackingStatus(defaultShape(), "nope", "acknowledged"), /sent tracking item not found/);
  console.log("PASS: testMarkSentTrackingStatusThrowsOnUnknownId");
}

function testMarkInboundTrackingStatusThrowsOnInvalidStatus() {
  let data = defaultShape();
  data = addInboundTrackingItem(data, { threadId: "t2", from: "y@corp.com", subject: "Re: Hi", receivedAt: "2026-07-20", gmailLink: "https://mail.google.com/y" }).data;
  const id = data.inboundTracking[0].id;
  assert.throws(() => markInboundTrackingStatus(data, id, "bogus"), /invalid status/);
  console.log("PASS: testMarkInboundTrackingStatusThrowsOnInvalidStatus");
}

function testSetSummary() {
  let data = defaultShape();
  data = setSummary(data, { headline: "2 need attention", topItems: ["Thing 1"], generatedAt: "2026-07-23T09:00:00Z" });
  assert.strictEqual(data.summary.headline, "2 need attention");
  assert.deepStrictEqual(data.summary.topItems, ["Thing 1"]);
  console.log("PASS: testSetSummary");
}

function testComputeNeedsAttention() {
  let data = defaultShape();
  data = addSentTrackingItem(data, { threadId: "t1", to: "x@corp.com", subject: "Hi", sentAt: "2026-07-10", gmailLink: "https://mail.google.com/x" }).data; // >3 days ago, awaiting_reply
  data = addSentTrackingItem(data, { threadId: "t2", to: "y@corp.com", subject: "Hi2", sentAt: "2026-07-22", gmailLink: "https://mail.google.com/y" }).data; // 1 day ago, not yet due
  data = addInboundTrackingItem(data, { threadId: "t3", from: "z@corp.com", subject: "Re", receivedAt: "2026-07-10", gmailLink: "https://mail.google.com/z" }).data; // >2 days ago
  const sentId = data.sentTracking.find(i => i.threadId === "t2").id;
  data = markSentTrackingStatus(data, sentId, "needs_acknowledgment"); // always counts
  const count = computeNeedsAttention(data, "2026-07-23");
  assert.strictEqual(count, 3, "t1 past threshold + t2 needs_acknowledgment + t3 past threshold");
  console.log("PASS: testComputeNeedsAttention");
}

function testComputeNeedsAttentionToleratesFullIsoTimestamps() {
  // Real scan-agent output uses full ISO timestamps (e.g. "2026-07-22T20:49:05Z"),
  // not plain "YYYY-MM-DD" — computeNeedsAttention must still do correct date math.
  let data = defaultShape();
  data = addSentTrackingItem(data, { threadId: "t1", to: "x@corp.com", subject: "Hi", sentAt: "2026-07-10T09:00:00Z", gmailLink: "https://mail.google.com/x" }).data;
  const count = computeNeedsAttention(data, "2026-07-23");
  assert.strictEqual(count, 1, "sentAt as a full ISO timestamp should still cross the 3-day threshold");
  console.log("PASS: testComputeNeedsAttentionToleratesFullIsoTimestamps");
}

function testValidStatusSets() {
  assert.deepStrictEqual([...VALID_SENT_STATUS].sort(), ["acknowledged", "awaiting_reply", "dismissed", "needs_acknowledgment"]);
  assert.deepStrictEqual([...VALID_INBOUND_STATUS].sort(), ["acknowledged", "awaiting_response", "dismissed", "needs_acknowledgment"]);
  console.log("PASS: testValidStatusSets");
}

testReadReturnsUnavailableWhenMissing();
testReadReturnsUnavailableOnCorruptJson();
testWriteThenReadRoundTrip();
testWriteThrowsOnInvalidSentStatus();
testWriteThrowsOnInvalidInboundStatus();
testAddSentTrackingItemAppendsAndDedups();
testAddInboundTrackingItemAppendsAndDedups();
testMarkSentTrackingStatus();
testMarkSentTrackingStatusThrowsOnUnknownId();
testMarkInboundTrackingStatusThrowsOnInvalidStatus();
testSetSummary();
testComputeNeedsAttention();
testComputeNeedsAttentionToleratesFullIsoTimestamps();
testValidStatusSets();
fs.unlinkSync(TMP);
console.log("PASS: all email_triage_store tests");
