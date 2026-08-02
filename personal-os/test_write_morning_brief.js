const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "write-morning-brief-test-"));
const INPUT = path.join(TMP_DIR, "input.json");
const OUTPUT = path.join(TMP_DIR, "morning_brief.json");

function testWritesValidBriefFile() {
  fs.writeFileSync(INPUT, JSON.stringify({
    compiledAt: "2026-07-23T06:00:00-07:00", dateFor: "2026-07-23",
    script: "Morning, Aiden. Nothing urgent overnight.",
    sections: { emailHeadline: null, newJobsCount: 0, weatherSummary: "62F, foggy" },
  }));
  execFileSync("node", [path.join(__dirname, "write_morning_brief.js"), INPUT, OUTPUT]);
  const written = JSON.parse(fs.readFileSync(OUTPUT, "utf8"));
  assert.strictEqual(written.dateFor, "2026-07-23");
  console.log("PASS: testWritesValidBriefFile");
}

function testThrowsOnEmptyScript() {
  fs.writeFileSync(INPUT, JSON.stringify({
    compiledAt: "2026-07-23T06:00:00-07:00", dateFor: "2026-07-23", script: "",
    sections: { emailHeadline: null, newJobsCount: 0, weatherSummary: null },
  }));
  assert.throws(() => {
    execFileSync("node", [path.join(__dirname, "write_morning_brief.js"), INPUT, OUTPUT], { stdio: "pipe" });
  });
  console.log("PASS: testThrowsOnEmptyScript");
}

function testRejectsFlagLikeOutputPath() {
  fs.writeFileSync(INPUT, JSON.stringify({
    compiledAt: "2026-07-23T06:00:00-07:00", dateFor: "2026-07-23",
    script: "Morning, Aiden.",
    sections: { emailHeadline: null, newJobsCount: 0, weatherSummary: null },
  }));
  assert.throws(() => {
    execFileSync("node", [path.join(__dirname, "write_morning_brief.js"), INPUT, "--evil-flag"], { stdio: "pipe" });
  });
  console.log("PASS: testRejectsFlagLikeOutputPath");
}

testWritesValidBriefFile();
testThrowsOnEmptyScript();
testRejectsFlagLikeOutputPath();
fs.rmSync(TMP_DIR, { recursive: true, force: true });
console.log("PASS: all write_morning_brief tests");
