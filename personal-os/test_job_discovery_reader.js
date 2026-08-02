// personal-os/test_job_discovery_reader.js
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { readJobDiscoveryCandidates, MAX_NEW_CANDIDATES_SHOWN } = require("./lib/job_discovery_reader");

const FIXTURE = path.join(__dirname, "fixtures", "sample_candidates.json");
const MISSING = path.join(__dirname, "fixtures", "does_not_exist_candidates.json");
const CORRUPT = path.join(__dirname, "fixtures", "corrupt_candidates.json");
const MANY_NEW = path.join(os.tmpdir(), `job_discovery_many_new_${Date.now()}.json`);

function testReadsCandidatesAndCountsNew() {
  const summary = readJobDiscoveryCandidates(FIXTURE);
  assert.strictEqual(summary.available, true);
  assert.strictEqual(summary.candidates.length, 4);
  assert.strictEqual(summary.newCount, 2, "only cand-1 and cand-2 have status new");
  console.log("PASS: testReadsCandidatesAndCountsNew");
}

function testReturnsUnavailableWhenFileMissing() {
  const summary = readJobDiscoveryCandidates(MISSING);
  assert.strictEqual(summary.available, false);
  assert.deepStrictEqual(summary.candidates, []);
  assert.strictEqual(summary.newCount, 0);
  console.log("PASS: testReturnsUnavailableWhenFileMissing");
}

function testReturnsUnavailableWhenFileCorrupt() {
  const fs = require("fs");
  fs.writeFileSync(CORRUPT, "{ not valid json");
  const summary = readJobDiscoveryCandidates(CORRUPT);
  assert.strictEqual(summary.available, false);
  assert.strictEqual(summary.newCount, 0);
  fs.unlinkSync(CORRUPT);
  console.log("PASS: testReturnsUnavailableWhenFileCorrupt");
}

function testCapsNewCandidatesAt50SortedNewestFirst() {
  const candidates = [];
  for (let i = 0; i < 60; i++) {
    const day = String((i % 28) + 1).padStart(2, "0");
    candidates.push({
      id: `cand-${i}`,
      company: `Co ${i}`,
      role: "Intern",
      url: `https://example.com/${i}`,
      category: "gtm",
      foundAt: `2026-0${i < 30 ? "6" : "7"}-${day}`,
      status: "new",
    });
  }
  fs.writeFileSync(MANY_NEW, JSON.stringify({ candidates }));
  const summary = readJobDiscoveryCandidates(MANY_NEW);
  assert.strictEqual(summary.available, true);
  const shownNew = summary.candidates.filter(c => c.status === "new");
  assert.strictEqual(shownNew.length, MAX_NEW_CANDIDATES_SHOWN, "display should cap at 50 new candidates");
  assert.strictEqual(summary.newCount, 60, "newCount should reflect the true total, not the capped display list");
  for (let i = 1; i < shownNew.length; i++) {
    assert(shownNew[i - 1].foundAt >= shownNew[i].foundAt, "shown candidates should be sorted newest-first by foundAt");
  }
  // Candidates beyond the cap must still exist in the underlying file, just not displayed.
  const onDisk = JSON.parse(fs.readFileSync(MANY_NEW, "utf8"));
  assert.strictEqual(onDisk.candidates.length, 60, "the file itself must be untouched by the display cap");
  fs.unlinkSync(MANY_NEW);
  console.log("PASS: testCapsNewCandidatesAt50SortedNewestFirst");
}

testReadsCandidatesAndCountsNew();
testReturnsUnavailableWhenFileMissing();
testReturnsUnavailableWhenFileCorrupt();
testCapsNewCandidatesAt50SortedNewestFirst();
console.log("PASS: all job_discovery_reader tests");
