// personal-os/test_write_events.js
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "write-events-test-"));
const INPUT = path.join(TMP_DIR, "input.json");
const OUTPUT = path.join(TMP_DIR, "events.json");

function testWritesValidEventsFile() {
  fs.writeFileSync(INPUT, JSON.stringify({
    scannedAt: "2026-07-21T18:00:00-07:00",
    weekOf: "2026-07-20",
    events: [
      { title: "Test Rave", category: "rave", date: "2026-07-24", time: "22:00", location: "Some Club", link: "https://example.com", note: "matches taste" },
    ],
  }));
  execFileSync("node", [path.join(__dirname, "write_events.js"), INPUT, OUTPUT]);
  const written = JSON.parse(fs.readFileSync(OUTPUT, "utf8"));
  assert.strictEqual(written.events.length, 1);
  assert.strictEqual(written.events[0].title, "Test Rave");
  console.log("PASS: testWritesValidEventsFile");
}

function testThrowsOnInvalidCategory() {
  fs.writeFileSync(INPUT, JSON.stringify({
    scannedAt: "2026-07-21T18:00:00-07:00",
    weekOf: "2026-07-20",
    events: [
      { title: "X", category: "bogus", date: "2026-07-24", time: "22:00", location: "Y", link: "https://example.com", note: "Z" },
    ],
  }));
  assert.throws(() => {
    execFileSync("node", [path.join(__dirname, "write_events.js"), INPUT, OUTPUT], { stdio: "pipe" });
  });
  console.log("PASS: testThrowsOnInvalidCategory");
}

function testRejectsFlagLikeOutputPath() {
  fs.writeFileSync(INPUT, JSON.stringify({
    scannedAt: "2026-07-21T18:00:00-07:00",
    weekOf: "2026-07-20",
    events: [],
  }));
  assert.throws(() => {
    execFileSync("node", [path.join(__dirname, "write_events.js"), INPUT, "--evil-flag"], { stdio: "pipe" });
  });
  console.log("PASS: testRejectsFlagLikeOutputPath");
}

testWritesValidEventsFile();
testThrowsOnInvalidCategory();
testRejectsFlagLikeOutputPath();
fs.rmSync(TMP_DIR, { recursive: true, force: true });
console.log("PASS: all write_events tests");
