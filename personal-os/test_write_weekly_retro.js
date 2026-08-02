const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "write-weekly-retro-test-"));
const INPUT = path.join(TMP_DIR, "input.json");
const OUTPUT = path.join(TMP_DIR, "weekly_retro.json");

function samplePayload(overrides = {}) {
  return {
    compiledAt: "2026-07-26T18:00:00-07:00", weekOf: "2026-07-20", weekEndDate: "2026-07-26",
    summary: "Quiet week.",
    applications: { submittedThisWeek: 1, responsesThisWeek: 0, byStatus: { submitted: 1 } },
    chores: { maintained: [], broken: [] },
    networking: { cameDue: 0, actedOn: 0 },
    jobDiscovery: { total: 2, byCategory: { gtm: 2 } },
    ...overrides,
  };
}

function testWritesValidRetroFile() {
  fs.writeFileSync(INPUT, JSON.stringify(samplePayload()));
  execFileSync("node", [path.join(__dirname, "write_weekly_retro.js"), INPUT, OUTPUT]);
  const written = JSON.parse(fs.readFileSync(OUTPUT, "utf8"));
  assert.strictEqual(written.weekEndDate, "2026-07-26");
  console.log("PASS: testWritesValidRetroFile");
}

function testThrowsOnEmptySummary() {
  fs.writeFileSync(INPUT, JSON.stringify(samplePayload({ summary: "" })));
  assert.throws(() => {
    execFileSync("node", [path.join(__dirname, "write_weekly_retro.js"), INPUT, OUTPUT], { stdio: "pipe" });
  });
  console.log("PASS: testThrowsOnEmptySummary");
}

function testRejectsFlagLikeOutputPath() {
  fs.writeFileSync(INPUT, JSON.stringify(samplePayload()));
  assert.throws(() => {
    execFileSync("node", [path.join(__dirname, "write_weekly_retro.js"), INPUT, "--evil-flag"], { stdio: "pipe" });
  });
  console.log("PASS: testRejectsFlagLikeOutputPath");
}

testWritesValidRetroFile();
testThrowsOnEmptySummary();
testRejectsFlagLikeOutputPath();
fs.rmSync(TMP_DIR, { recursive: true, force: true });
console.log("PASS: all write_weekly_retro tests");
