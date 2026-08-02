const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { readMorningBrief, writeMorningBrief } = require("./lib/morning_brief_store");

const TMP = path.join(os.tmpdir(), `morning_brief_store_test_${Date.now()}.json`);

function testReadReturnsUnavailableWhenMissing() {
  if (fs.existsSync(TMP)) fs.unlinkSync(TMP);
  const data = readMorningBrief(TMP);
  assert.strictEqual(data.available, false);
  console.log("PASS: testReadReturnsUnavailableWhenMissing");
}

function testReadReturnsUnavailableOnCorruptJson() {
  fs.writeFileSync(TMP, "{not valid json");
  const data = readMorningBrief(TMP);
  assert.strictEqual(data.available, false);
  console.log("PASS: testReadReturnsUnavailableOnCorruptJson");
}

function testWriteThenReadRoundTrip() {
  const payload = {
    compiledAt: "2026-07-23T06:00:00-07:00", dateFor: "2026-07-23",
    script: "Morning, Aiden. Overnight: one recruiter thread needs a reply. Two new roles matched your search. It's 58 and clear in SF today.",
    sections: { emailHeadline: "1 recruiter thread needs a reply", newJobsCount: 2, weatherSummary: "58F, clear" },
  };
  writeMorningBrief(TMP, payload);
  const reread = readMorningBrief(TMP);
  assert.strictEqual(reread.available, true);
  assert.strictEqual(reread.dateFor, "2026-07-23");
  assert.strictEqual(reread.sections.newJobsCount, 2);
  console.log("PASS: testWriteThenReadRoundTrip");
}

function testWriteThrowsOnEmptyScript() {
  const payload = {
    compiledAt: "2026-07-23T06:00:00-07:00", dateFor: "2026-07-23", script: "",
    sections: { emailHeadline: null, newJobsCount: 0, weatherSummary: null },
  };
  assert.throws(() => writeMorningBrief(TMP, payload), /script must be a non-empty string/);
  console.log("PASS: testWriteThrowsOnEmptyScript");
}

function testWriteThrowsOnInvalidSections() {
  const payload = {
    compiledAt: "2026-07-23T06:00:00-07:00", dateFor: "2026-07-23", script: "Hi",
    sections: { emailHeadline: null, newJobsCount: "two", weatherSummary: null },
  };
  assert.throws(() => writeMorningBrief(TMP, payload), /newJobsCount must be a number/);
  console.log("PASS: testWriteThrowsOnInvalidSections");
}

testReadReturnsUnavailableWhenMissing();
testReadReturnsUnavailableOnCorruptJson();
testWriteThenReadRoundTrip();
testWriteThrowsOnEmptyScript();
testWriteThrowsOnInvalidSections();
fs.unlinkSync(TMP);
console.log("PASS: all morning_brief_store tests");
