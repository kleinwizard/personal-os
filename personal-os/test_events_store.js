// personal-os/test_events_store.js
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { readEvents, writeEvents, VALID_CATEGORIES } = require("./lib/events_store");

const TMP = path.join(os.tmpdir(), `events_store_test_${Date.now()}.json`);

function testReadEventsReturnsUnavailableWhenMissing() {
  if (fs.existsSync(TMP)) fs.unlinkSync(TMP);
  const data = readEvents(TMP);
  assert.strictEqual(data.available, false);
  assert.deepStrictEqual(data.events, []);
  console.log("PASS: testReadEventsReturnsUnavailableWhenMissing");
}

function testWriteThenReadRoundTrip() {
  const payload = {
    scannedAt: "2026-07-21T18:00:00-07:00",
    weekOf: "2026-07-20",
    events: [
      { title: "Test Rave", category: "rave", date: "2026-07-24", time: "22:00", location: "Some Club", link: "https://example.com", note: "matches taste" },
    ],
  };
  writeEvents(TMP, payload);
  const reread = readEvents(TMP);
  assert.strictEqual(reread.available, true);
  assert.strictEqual(reread.weekOf, "2026-07-20");
  assert.strictEqual(reread.events.length, 1);
  assert.strictEqual(reread.events[0].title, "Test Rave");
  console.log("PASS: testWriteThenReadRoundTrip");
}

function testWriteEventsThrowsOnInvalidCategory() {
  const payload = {
    scannedAt: "2026-07-21T18:00:00-07:00",
    weekOf: "2026-07-20",
    events: [
      { title: "X", category: "bogus", date: "2026-07-24", time: "22:00", location: "Y", link: "https://example.com", note: "Z" },
    ],
  };
  assert.throws(() => writeEvents(TMP, payload), /invalid category/);
  console.log("PASS: testWriteEventsThrowsOnInvalidCategory");
}

function testWriteEventsThrowsOnMissingField() {
  const payload = {
    scannedAt: "2026-07-21T18:00:00-07:00",
    weekOf: "2026-07-20",
    events: [
      { title: "X", category: "rave", date: "2026-07-24", time: "22:00", location: "Y", link: "https://example.com" },
    ],
  };
  assert.throws(() => writeEvents(TMP, payload), /missing or empty field "note"/);
  console.log("PASS: testWriteEventsThrowsOnMissingField");
}

function testReadEventsReturnsUnavailableOnCorruptJson() {
  fs.writeFileSync(TMP, "{not valid json");
  const data = readEvents(TMP);
  assert.strictEqual(data.available, false);
  assert.deepStrictEqual(data.events, []);
  console.log("PASS: testReadEventsReturnsUnavailableOnCorruptJson");
}

function testValidCategoriesSetMatchesSpec() {
  assert.deepStrictEqual(
    [...VALID_CATEGORIES].sort(),
    ["concert", "hike", "jazz", "lecture", "rave", "screening", "vinyl"],
  );
  console.log("PASS: testValidCategoriesSetMatchesSpec");
}

testReadEventsReturnsUnavailableWhenMissing();
testWriteThenReadRoundTrip();
testWriteEventsThrowsOnInvalidCategory();
testWriteEventsThrowsOnMissingField();
testReadEventsReturnsUnavailableOnCorruptJson();
testValidCategoriesSetMatchesSpec();
fs.unlinkSync(TMP);
console.log("PASS: all events_store tests");
