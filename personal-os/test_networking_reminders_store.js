// personal-os/test_networking_reminders_store.js
const assert = require("assert");
const {
  STAGES, STAGE_OFFSET_DAYS,
  readNetworkingReminders, writeNetworkingReminders, setStageStatus, computeReminderStatus,
  setStageAnnotation, clearStageAnnotation, getStageAnnotation,
} = require("./lib/networking_reminders_store");

function testDefaultsToNotYetDueBeforeOffset() {
  const data = { reminders: {} };
  const stages = computeReminderStatus({ date: "2026-07-24" }, "id-1", data, "2026-07-24");
  assert.strictEqual(stages.thankYou, "not_yet_due");
  assert.strictEqual(stages.twoWeek, "not_yet_due");
  assert.strictEqual(stages.oneMonth, "not_yet_due");
  assert.strictEqual(stages.sixMonth, "not_yet_due");
  console.log("PASS: testDefaultsToNotYetDueBeforeOffset");
}

function testBecomesDueAtEachStageOffset() {
  const data = { reminders: {} };
  const convoDate = "2026-01-01";
  const thankYouDue = computeReminderStatus({ date: convoDate }, "id-2", data, addDays(convoDate, STAGE_OFFSET_DAYS.thankYou));
  assert.strictEqual(thankYouDue.thankYou, "due");
  const twoWeekDue = computeReminderStatus({ date: convoDate }, "id-2", data, addDays(convoDate, STAGE_OFFSET_DAYS.twoWeek));
  assert.strictEqual(twoWeekDue.twoWeek, "due");
  const oneMonthDue = computeReminderStatus({ date: convoDate }, "id-2", data, addDays(convoDate, STAGE_OFFSET_DAYS.oneMonth));
  assert.strictEqual(oneMonthDue.oneMonth, "due");
  const sixMonthDue = computeReminderStatus({ date: convoDate }, "id-2", data, addDays(convoDate, STAGE_OFFSET_DAYS.sixMonth));
  assert.strictEqual(sixMonthDue.sixMonth, "due");
  console.log("PASS: testBecomesDueAtEachStageOffset");
}

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const t = Date.UTC(y, m - 1, d) + days * 86400000;
  const dt = new Date(t);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function testAcknowledgedStageStaysAcknowledgedEvenWhenDue() {
  let data = { reminders: {} };
  data = setStageStatus(data, "id-3", "thankYou", "acknowledged");
  const stages = computeReminderStatus({ date: "2026-01-01" }, "id-3", data, "2026-06-01");
  assert.strictEqual(stages.thankYou, "acknowledged");
  assert.strictEqual(stages.twoWeek, "due", "other stages are independent");
  console.log("PASS: testAcknowledgedStageStaysAcknowledgedEvenWhenDue");
}

function testSetStageStatusThrowsOnUnknownStage() {
  assert.throws(() => setStageStatus({ reminders: {} }, "id-4", "yearly", "acknowledged"));
  console.log("PASS: testSetStageStatusThrowsOnUnknownStage");
}

function testSetStageStatusThrowsOnInvalidStatus() {
  assert.throws(() => setStageStatus({ reminders: {} }, "id-5", "thankYou", "snoozed"));
  console.log("PASS: testSetStageStatusThrowsOnInvalidStatus");
}

function testWriteThenReadRoundTrip() {
  const os = require("os");
  const path = require("path");
  const fs = require("fs");
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "networking-reminders-test-")), "reminders.json");
  let data = { reminders: {} };
  data = setStageStatus(data, "id-6", "sixMonth", "dismissed");
  writeNetworkingReminders(tmp, data);
  const reloaded = readNetworkingReminders(tmp);
  assert.strictEqual(reloaded.reminders["id-6"].sixMonth, "dismissed");
  console.log("PASS: testWriteThenReadRoundTrip");
}

function testReadReturnsDefaultWhenFileMissing() {
  const data = readNetworkingReminders("/does/not/exist/reminders.json");
  assert.deepStrictEqual(data, { reminders: {}, annotations: {} });
  console.log("PASS: testReadReturnsDefaultWhenFileMissing");
}

function testSetStageAnnotationAddsNote() {
  let data = { reminders: {}, annotations: {} };
  data = setStageAnnotation(data, "id-7", "twoWeek", "may have changed companies", "2026-07-24");
  const annotation = getStageAnnotation(data, "id-7", "twoWeek");
  assert.deepStrictEqual(annotation, { note: "may have changed companies", checkedAt: "2026-07-24" });
  assert.strictEqual(getStageAnnotation(data, "id-7", "oneMonth"), null, "other stages are independent");
  console.log("PASS: testSetStageAnnotationAddsNote");
}

function testSetStageAnnotationThrowsOnEmptyNote() {
  assert.throws(() => setStageAnnotation({ reminders: {}, annotations: {} }, "id-8", "twoWeek", "", "2026-07-24"));
  console.log("PASS: testSetStageAnnotationThrowsOnEmptyNote");
}

function testAnnotationSurvivesWriteReadRoundTrip() {
  const os = require("os");
  const path = require("path");
  const fs = require("fs");
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "networking-annotation-test-")), "reminders.json");
  let data = { reminders: {}, annotations: {} };
  data = setStageAnnotation(data, "id-9", "sixMonth", "no longer listed at that company", "2026-07-24");
  writeNetworkingReminders(tmp, data);
  const reloaded = readNetworkingReminders(tmp);
  assert.strictEqual(getStageAnnotation(reloaded, "id-9", "sixMonth").note, "no longer listed at that company");
  console.log("PASS: testAnnotationSurvivesWriteReadRoundTrip");
}

function testSetStageStatusClearsAnnotationForThatStage() {
  let data = { reminders: {}, annotations: {} };
  data = setStageAnnotation(data, "id-10", "thankYou", "may have changed roles", "2026-07-24");
  data = setStageStatus(data, "id-10", "thankYou", "acknowledged");
  assert.strictEqual(getStageAnnotation(data, "id-10", "thankYou"), null, "resolving a stage clears its stale annotation");
  console.log("PASS: testSetStageStatusClearsAnnotationForThatStage");
}

function testClearStageAnnotationIsNoOpWhenNoneExists() {
  const data = { reminders: {}, annotations: {} };
  const result = clearStageAnnotation(data, "id-11", "thankYou");
  assert.deepStrictEqual(result, data);
  console.log("PASS: testClearStageAnnotationIsNoOpWhenNoneExists");
}

function testWriteThenReadRoundTripDefaultsMissingAnnotations() {
  const os = require("os");
  const path = require("path");
  const fs = require("fs");
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "networking-legacy-test-")), "reminders.json");
  // Simulate a pre-existing reminders.json written before annotations existed.
  fs.writeFileSync(tmp, JSON.stringify({ reminders: {} }));
  const reloaded = readNetworkingReminders(tmp);
  assert.deepStrictEqual(reloaded.annotations, {});
  console.log("PASS: testWriteThenReadRoundTripDefaultsMissingAnnotations");
}

testDefaultsToNotYetDueBeforeOffset();
testBecomesDueAtEachStageOffset();
testAcknowledgedStageStaysAcknowledgedEvenWhenDue();
testSetStageStatusThrowsOnUnknownStage();
testSetStageStatusThrowsOnInvalidStatus();
testWriteThenReadRoundTrip();
testReadReturnsDefaultWhenFileMissing();
testSetStageAnnotationAddsNote();
testSetStageAnnotationThrowsOnEmptyNote();
testAnnotationSurvivesWriteReadRoundTrip();
testSetStageStatusClearsAnnotationForThatStage();
testClearStageAnnotationIsNoOpWhenNoneExists();
testWriteThenReadRoundTripDefaultsMissingAnnotations();
console.log("PASS: all networking_reminders_store tests");
