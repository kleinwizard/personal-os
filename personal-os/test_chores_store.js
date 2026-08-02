const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  readChores, writeChores, addChore, markChoreDone, removeChore, withDueStatus, computeLongestStreak,
} = require("./lib/chores_store");

const TMP = path.join(os.tmpdir(), `chores_store_test_${Date.now()}.json`);

function testReadChoresCreatesDefaultIfMissing() {
  if (fs.existsSync(TMP)) fs.unlinkSync(TMP);
  const data = readChores(TMP);
  assert.deepStrictEqual(data, { chores: [] });
  assert(fs.existsSync(TMP), "should have created the file");
  console.log("PASS: testReadChoresCreatesDefaultIfMissing");
}

function testWriteReadRoundTrip() {
  const data = {
    chores: [{ id: "c1", name: "Take out trash", intervalDays: 7, createdAt: "2026-07-23", lastCompleted: null, completionHistory: [], streak: 0 }],
  };
  writeChores(TMP, data);
  const reread = readChores(TMP);
  assert.deepStrictEqual(reread, data);
  console.log("PASS: testWriteReadRoundTrip");
}

function testWriteChoresThrowsOnInvalidIntervalDays() {
  const data = { chores: [{ id: "c1", name: "X", intervalDays: 0, createdAt: "2026-07-23", lastCompleted: null, completionHistory: [], streak: 0 }] };
  assert.throws(() => writeChores(TMP, data), /intervalDays must be a positive integer/);
  console.log("PASS: testWriteChoresThrowsOnInvalidIntervalDays");
}

function testWriteChoresThrowsOnEmptyName() {
  const data = { chores: [{ id: "c1", name: "", intervalDays: 7, createdAt: "2026-07-23", lastCompleted: null, completionHistory: [], streak: 0 }] };
  assert.throws(() => writeChores(TMP, data), /name must be a non-empty string/);
  console.log("PASS: testWriteChoresThrowsOnEmptyName");
}

function testAddChore() {
  let data = { chores: [] };
  data = addChore(data, { name: "Laundry", intervalDays: 21 });
  assert.strictEqual(data.chores.length, 1);
  assert.strictEqual(data.chores[0].name, "Laundry");
  assert.strictEqual(data.chores[0].intervalDays, 21);
  assert.strictEqual(data.chores[0].lastCompleted, null);
  assert.deepStrictEqual(data.chores[0].completionHistory, []);
  assert.strictEqual(data.chores[0].streak, 0);
  assert(data.chores[0].id, "should have generated an id");
  assert(data.chores[0].createdAt, "should have set createdAt");
  console.log("PASS: testAddChore");
}

function testMarkChoreDoneNotOverdueIncrementsStreak() {
  let data = {
    chores: [{ id: "c1", name: "Trash", intervalDays: 7, createdAt: "2026-07-01", lastCompleted: "2026-07-20", completionHistory: ["2026-07-20"], streak: 2 }],
  };
  data = markChoreDone(data, "c1", "2026-07-23");
  const chore = data.chores[0];
  assert.strictEqual(chore.lastCompleted, "2026-07-23");
  assert.deepStrictEqual(chore.completionHistory, ["2026-07-20", "2026-07-23"]);
  assert.strictEqual(chore.streak, 3, "not overdue at mark time, streak should increment");
  console.log("PASS: testMarkChoreDoneNotOverdueIncrementsStreak");
}

function testMarkChoreDoneWhileOverdueResetsStreak() {
  let data = {
    chores: [{ id: "c1", name: "Trash", intervalDays: 7, createdAt: "2026-07-01", lastCompleted: "2026-07-01", completionHistory: ["2026-07-01"], streak: 5 }],
  };
  data = markChoreDone(data, "c1", "2026-07-23");
  const chore = data.chores[0];
  assert.strictEqual(chore.streak, 1, "overdue at mark time, streak should reset to 1");
  console.log("PASS: testMarkChoreDoneWhileOverdueResetsStreak");
}

function testMarkChoreDoneThrowsOnUnknownId() {
  const data = { chores: [] };
  assert.throws(() => markChoreDone(data, "nope", "2026-07-23"), /chore not found/);
  console.log("PASS: testMarkChoreDoneThrowsOnUnknownId");
}

function testRemoveChore() {
  let data = { chores: [{ id: "c1", name: "X", intervalDays: 7, createdAt: "2026-07-23", lastCompleted: null, completionHistory: [], streak: 0 }] };
  data = removeChore(data, "c1");
  assert.strictEqual(data.chores.length, 0);
  console.log("PASS: testRemoveChore");
}

function testRemoveChoreThrowsOnUnknownId() {
  const data = { chores: [] };
  assert.throws(() => removeChore(data, "nope"), /chore not found/);
  console.log("PASS: testRemoveChoreThrowsOnUnknownId");
}

function testWithDueStatusNeverCompletedGracePeriod() {
  const data = { chores: [{ id: "c1", name: "X", intervalDays: 7, createdAt: "2026-07-23", lastCompleted: null, completionHistory: [], streak: 0 }] };
  const okToday = withDueStatus(data, "2026-07-23");
  assert.strictEqual(okToday.chores[0].dueStatus, "ok");
  const overdueTomorrow = withDueStatus(data, "2026-07-24");
  assert.strictEqual(overdueTomorrow.chores[0].dueStatus, "overdue");
  console.log("PASS: testWithDueStatusNeverCompletedGracePeriod");
}

function testComputeLongestStreak() {
  const chore = {
    id: "c1", name: "X", intervalDays: 7, createdAt: "2026-06-01",
    // gaps: 6, 6 (streak grows to 3), then 18 (resets to 1), then 5 (grows to 2)
    completionHistory: ["2026-06-01", "2026-06-07", "2026-06-13", "2026-07-01", "2026-07-06"],
    lastCompleted: "2026-07-06", streak: 2,
  };
  const longest = computeLongestStreak(chore);
  assert.strictEqual(longest, 3, "first 3 completions are <7 days apart (streak grows to 3), then a gap resets it");
  console.log("PASS: testComputeLongestStreak");
}

function testWithDueStatusComputedFromLastCompleted() {
  const data = { chores: [{ id: "c1", name: "X", intervalDays: 7, createdAt: "2026-07-01", lastCompleted: "2026-07-17", completionHistory: ["2026-07-17"], streak: 1 }] };
  const notYetOverdue = withDueStatus(data, "2026-07-23");
  assert.strictEqual(notYetOverdue.chores[0].dueStatus, "ok", "6 days since completion, interval 7");
  const nowOverdue = withDueStatus(data, "2026-07-24");
  assert.strictEqual(nowOverdue.chores[0].dueStatus, "overdue", "7 days since completion, interval 7");
  console.log("PASS: testWithDueStatusComputedFromLastCompleted");
}

testReadChoresCreatesDefaultIfMissing();
testWriteReadRoundTrip();
testWriteChoresThrowsOnInvalidIntervalDays();
testWriteChoresThrowsOnEmptyName();
testAddChore();
testMarkChoreDoneNotOverdueIncrementsStreak();
testMarkChoreDoneWhileOverdueResetsStreak();
testMarkChoreDoneThrowsOnUnknownId();
testRemoveChore();
testRemoveChoreThrowsOnUnknownId();
testWithDueStatusNeverCompletedGracePeriod();
testWithDueStatusComputedFromLastCompleted();
testComputeLongestStreak();
fs.unlinkSync(TMP);
console.log("PASS: all chores_store tests");
