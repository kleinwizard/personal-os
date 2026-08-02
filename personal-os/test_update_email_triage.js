const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "update-email-triage-test-"));
const TRIAGE_FILE = path.join(TMP_DIR, "email_triage.json");

function run(args) {
  return execFileSync("node", [path.join(__dirname, "update_email_triage.js"), ...args, "--file", TRIAGE_FILE]).toString();
}

function writePayload(name, obj) {
  const p = path.join(TMP_DIR, name);
  fs.writeFileSync(p, JSON.stringify(obj));
  return p;
}

function testMarkSentTrackedAddsItem() {
  const payloadPath = writePayload("sent1.json", { to: "recruiter@corp.com", subject: "Following up", sentAt: "2026-07-20", gmailLink: "https://mail.google.com/x" });
  const output = run(["mark-sent-tracked", "thread-1", payloadPath]);
  assert(output.includes("Tracked"), `expected "Tracked" in output, got: ${output}`);
  const data = JSON.parse(fs.readFileSync(TRIAGE_FILE, "utf8"));
  assert.strictEqual(data.sentTracking.length, 1);
  assert.strictEqual(data.sentTracking[0].threadId, "thread-1");
  assert.strictEqual(data.sentTracking[0].status, "awaiting_reply");
  assert(data.lastJudgmentAt, "should have set lastJudgmentAt");
  console.log("PASS: testMarkSentTrackedAddsItem");
}

function testMarkInboundTrackedAddsItem() {
  const payloadPath = writePayload("inbound1.json", { from: "recruiter@corp.com", subject: "Re: Following up", receivedAt: "2026-07-21", gmailLink: "https://mail.google.com/y" });
  const output = run(["mark-inbound-tracked", "thread-2", payloadPath]);
  assert(output.includes("Tracked"), `expected "Tracked" in output, got: ${output}`);
  const data = JSON.parse(fs.readFileSync(TRIAGE_FILE, "utf8"));
  assert.strictEqual(data.inboundTracking.length, 1);
  assert.strictEqual(data.inboundTracking[0].status, "awaiting_response");
  console.log("PASS: testMarkInboundTrackedAddsItem");
}

function testMarkReplyDetected() {
  const data = JSON.parse(fs.readFileSync(TRIAGE_FILE, "utf8"));
  const id = data.sentTracking[0].id;
  const output = run(["mark-reply-detected", id]);
  assert(output.includes("Marked"), `expected "Marked" in output, got: ${output}`);
  const reread = JSON.parse(fs.readFileSync(TRIAGE_FILE, "utf8"));
  assert.strictEqual(reread.sentTracking[0].status, "needs_acknowledgment");
  assert(reread.lastScanAt, "should have set lastScanAt");
  console.log("PASS: testMarkReplyDetected");
}

function testMarkResponseDetected() {
  const data = JSON.parse(fs.readFileSync(TRIAGE_FILE, "utf8"));
  const id = data.inboundTracking[0].id;
  const output = run(["mark-response-detected", id]);
  assert(output.includes("Marked"), `expected "Marked" in output, got: ${output}`);
  const reread = JSON.parse(fs.readFileSync(TRIAGE_FILE, "utf8"));
  assert.strictEqual(reread.inboundTracking[0].status, "needs_acknowledgment");
  console.log("PASS: testMarkResponseDetected");
}

function testSetSummaryUpdatesHeadline() {
  const payloadPath = writePayload("summary1.json", { headline: "2 need attention", topItems: ["Recruiter thread needs a reply"], generatedAt: "2026-07-23T09:00:00Z" });
  const output = run(["set-summary", payloadPath]);
  assert(output.includes("Summary updated"), `expected "Summary updated" in output, got: ${output}`);
  const data = JSON.parse(fs.readFileSync(TRIAGE_FILE, "utf8"));
  assert.strictEqual(data.summary.headline, "2 need attention");
  console.log("PASS: testSetSummaryUpdatesHeadline");
}

function testRejectsWrongArgCount() {
  assert.throws(() => run(["mark-reply-detected"]), /Usage|expected/);
  console.log("PASS: testRejectsWrongArgCount");
}

function testRejectsFlagLikePositionalValue() {
  assert.throws(() => run(["mark-reply-detected", "--evil"]), /Usage|expected|flag-like/);
  console.log("PASS: testRejectsFlagLikePositionalValue");
}

testMarkSentTrackedAddsItem();
testMarkInboundTrackedAddsItem();
testMarkReplyDetected();
testMarkResponseDetected();
testSetSummaryUpdatesHeadline();
testRejectsWrongArgCount();
testRejectsFlagLikePositionalValue();
fs.rmSync(TMP_DIR, { recursive: true, force: true });
console.log("PASS: all update_email_triage tests");
