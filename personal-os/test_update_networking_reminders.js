const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "update-networking-reminders-test-"));
const REMINDERS_FILE = path.join(TMP_DIR, "networking_reminders.json");
const CSV_FILE = path.join(TMP_DIR, "networking.csv");

const HEADER = "contact_name,company,role_title,date,channel,summary,follow_up_needed,next_step_date,introduced_by,introduced_to";

function writeCsv(rows) {
  fs.writeFileSync(CSV_FILE, [HEADER, ...rows].join("\n") + "\n");
}

function run(args) {
  return execFileSync("node", [
    path.join(__dirname, "update_networking_reminders.js"), ...args, "--file", REMINDERS_FILE, "--csv", CSV_FILE,
  ]).toString();
}

function writePayload(name, obj) {
  const p = path.join(TMP_DIR, name);
  fs.writeFileSync(p, JSON.stringify(obj));
  return p;
}

function testListDueReturnsEmptyWhenNothingDue() {
  // Must stay in the future relative to the run date, not a hardcoded one:
  // a fixed date silently becomes "due" once it ages past the thankYou offset.
  const farFuture = shiftDate(todayStr(), 30);
  writeCsv([`Jane Doe,Acme,Engineer,${farFuture},coffee chat,discussed the role,false,,,`]);
  const output = run(["list-due"]);
  const parsed = JSON.parse(output);
  assert.deepStrictEqual(parsed.due, []);
  console.log("PASS: testListDueReturnsEmptyWhenNothingDue");
}

function testListDueReturnsDueThankYouStage() {
  // thankYou offset is 2 days — a conversation logged 10 days ago is due.
  const tenDaysAgo = shiftDate(todayStr(), -10);
  writeCsv([`John Smith,Beta Corp,Manager,${tenDaysAgo},intro call,talked about the team,false,,,`]);
  const output = run(["list-due"]);
  const parsed = JSON.parse(output);
  const thankYouEntry = parsed.due.find(d => d.stage === "thankYou" && d.contact_name === "John Smith");
  assert(thankYouEntry, `expected a due thankYou entry, got: ${output}`);
  assert.strictEqual(thankYouEntry.company, "Beta Corp");
  console.log("PASS: testListDueReturnsDueThankYouStage");
}

function testAnnotateStageWritesNote() {
  const tenDaysAgo = shiftDate(todayStr(), -10);
  const id = `John Smith::Beta Corp::${tenDaysAgo}`;
  const payloadPath = writePayload("annotation1.json", { note: "may have changed companies — worth confirming before following up", checkedAt: todayStr() });
  const output = run(["annotate-stage", id, "thankYou", payloadPath]);
  assert(output.includes("Annotated"), `expected "Annotated" in output, got: ${output}`);
  const data = JSON.parse(fs.readFileSync(REMINDERS_FILE, "utf8"));
  assert.strictEqual(data.annotations[id].thankYou.note, "may have changed companies — worth confirming before following up");
  console.log("PASS: testAnnotateStageWritesNote");
}

function testAnnotateStageRejectsUnknownStage() {
  const payloadPath = writePayload("annotation2.json", { note: "x" });
  assert.throws(() => run(["annotate-stage", "some-id", "yearly", payloadPath]), /unknown reminder stage/);
  console.log("PASS: testAnnotateStageRejectsUnknownStage");
}

function testAnnotateStageRejectsEmptyNote() {
  const payloadPath = writePayload("annotation3.json", { note: "" });
  assert.throws(() => run(["annotate-stage", "some-id", "thankYou", payloadPath]), /Usage|note/);
  console.log("PASS: testAnnotateStageRejectsEmptyNote");
}

function testRejectsFlagLikePositionalValue() {
  assert.throws(() => run(["annotate-stage", "--evil", "thankYou", "x"]), /Usage|flag-like/);
  console.log("PASS: testRejectsFlagLikePositionalValue");
}

function testRejectsWrongArgCount() {
  assert.throws(() => run(["annotate-stage", "some-id"]), /Usage|expected/);
  console.log("PASS: testRejectsWrongArgCount");
}

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function shiftDate(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const t = Date.UTC(y, m - 1, d) + days * 86400000;
  const dt = new Date(t);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

testListDueReturnsEmptyWhenNothingDue();
testListDueReturnsDueThankYouStage();
testAnnotateStageWritesNote();
testAnnotateStageRejectsUnknownStage();
testAnnotateStageRejectsEmptyNote();
testRejectsFlagLikePositionalValue();
testRejectsWrongArgCount();
fs.rmSync(TMP_DIR, { recursive: true, force: true });
console.log("PASS: all update_networking_reminders tests");
