// personal-os/test_goals_store.js
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  readGoals, writeGoals, addLongTermGoal, updateLongTermGoalStatus,
  ensureTodayChecklist, addChecklistItem, toggleChecklistItem,
} = require("./lib/goals_store");

const TMP = path.join(os.tmpdir(), `goals_store_test_${Date.now()}.json`);

function testReadGoalsCreatesDefaultIfMissing() {
  if (fs.existsSync(TMP)) fs.unlinkSync(TMP);
  const data = readGoals(TMP);
  assert.deepStrictEqual(data, { longTerm: [], dailyHistory: {} });
  assert(fs.existsSync(TMP), "should have created the file");
  console.log("PASS: testReadGoalsCreatesDefaultIfMissing");
}

function testWriteReadRoundTrip() {
  const data = { longTerm: [{ id: "g1", title: "Learn Swift", notes: "", status: "active" }], dailyHistory: {} };
  writeGoals(TMP, data);
  const reread = readGoals(TMP);
  assert.deepStrictEqual(reread, data);
  console.log("PASS: testWriteReadRoundTrip");
}

function testAddLongTermGoal() {
  let data = { longTerm: [], dailyHistory: {} };
  data = addLongTermGoal(data, { title: "Ship Dawn", notes: "Get to App Store" });
  assert.strictEqual(data.longTerm.length, 1);
  assert.strictEqual(data.longTerm[0].title, "Ship Dawn");
  assert.strictEqual(data.longTerm[0].status, "active");
  assert(data.longTerm[0].id, "should have generated an id");
  console.log("PASS: testAddLongTermGoal");
}

function testUpdateLongTermGoalStatus() {
  let data = { longTerm: [{ id: "g1", title: "X", notes: "", status: "active" }], dailyHistory: {} };
  data = updateLongTermGoalStatus(data, "g1", "done");
  assert.strictEqual(data.longTerm[0].status, "done");
  console.log("PASS: testUpdateLongTermGoalStatus");
}

function testUpdateLongTermGoalStatusThrowsOnUnknownId() {
  const data = { longTerm: [], dailyHistory: {} };
  assert.throws(() => updateLongTermGoalStatus(data, "nope", "done"), /goal not found/);
  console.log("PASS: testUpdateLongTermGoalStatusThrowsOnUnknownId");
}

function testUpdateLongTermGoalStatusThrowsOnInvalidStatus() {
  const data = { longTerm: [{ id: "g1", title: "X", notes: "", status: "active" }], dailyHistory: {} };
  assert.throws(() => updateLongTermGoalStatus(data, "g1", "bogus"), /invalid status/);
  console.log("PASS: testUpdateLongTermGoalStatusThrowsOnInvalidStatus");
}

function testEnsureTodayChecklistIsIdempotent() {
  let data = { longTerm: [], dailyHistory: {} };
  data = ensureTodayChecklist(data, "2026-07-21");
  assert.deepStrictEqual(data.dailyHistory["2026-07-21"], []);
  const again = ensureTodayChecklist(data, "2026-07-21");
  assert.strictEqual(again, data, "should return same reference when already present");
  console.log("PASS: testEnsureTodayChecklistIsIdempotent");
}

function testAddChecklistItem() {
  let data = { longTerm: [], dailyHistory: {} };
  data = addChecklistItem(data, "2026-07-21", "Workout");
  assert.deepStrictEqual(data.dailyHistory["2026-07-21"], [{ text: "Workout", done: false }]);
  console.log("PASS: testAddChecklistItem");
}

function testToggleChecklistItem() {
  let data = { longTerm: [], dailyHistory: { "2026-07-21": [{ text: "Workout", done: false }] } };
  data = toggleChecklistItem(data, "2026-07-21", 0);
  assert.strictEqual(data.dailyHistory["2026-07-21"][0].done, true);
  data = toggleChecklistItem(data, "2026-07-21", 0);
  assert.strictEqual(data.dailyHistory["2026-07-21"][0].done, false);
  console.log("PASS: testToggleChecklistItem");
}

function testToggleChecklistItemThrowsOnBadIndex() {
  const data = { longTerm: [], dailyHistory: { "2026-07-21": [] } };
  assert.throws(() => toggleChecklistItem(data, "2026-07-21", 0), /no checklist item/);
  console.log("PASS: testToggleChecklistItemThrowsOnBadIndex");
}

testReadGoalsCreatesDefaultIfMissing();
testWriteReadRoundTrip();
testAddLongTermGoal();
testUpdateLongTermGoalStatus();
testUpdateLongTermGoalStatusThrowsOnUnknownId();
testUpdateLongTermGoalStatusThrowsOnInvalidStatus();
testEnsureTodayChecklistIsIdempotent();
testAddChecklistItem();
testToggleChecklistItem();
testToggleChecklistItemThrowsOnBadIndex();
fs.unlinkSync(TMP);
console.log("PASS: all goals_store tests");
