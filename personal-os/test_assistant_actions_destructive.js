const assert = require("assert");
const path = require("path");
const { execFileSync } = require("child_process");
const { readChores, writeChores, addChore } = require("./lib/chores_store");
const { readGoals, writeGoals, addLongTermGoal } = require("./lib/goals_store");

const CHORES_PATH = path.join(__dirname, "data", "chores.json");
const GOALS_PATH = path.join(__dirname, "data", "goals.json");

function run(script, args = []) {
  return execFileSync("node", [path.join(__dirname, "assistant_actions", script), ...args]).toString();
}

function testRemoveChore() {
  let data = addChore(readChores(CHORES_PATH), { name: "Assistant destructive test chore", intervalDays: 5 });
  writeChores(CHORES_PATH, data);
  const chore = data.chores.find(c => c.name === "Assistant destructive test chore");
  const out = JSON.parse(run("remove_chore.js", [chore.id]));
  assert(!out.chores.some(c => c.id === chore.id));
  console.log("PASS: testRemoveChore");
}

function testUpdateGoalStatus() {
  let data = addLongTermGoal(readGoals(GOALS_PATH), { title: "Assistant destructive test goal", notes: "" });
  writeGoals(GOALS_PATH, data);
  const goal = data.longTerm.find(g => g.title === "Assistant destructive test goal");
  const out = JSON.parse(run("update_goal_status.js", [goal.id, "done"]));
  assert.strictEqual(out.longTerm.find(g => g.id === goal.id).status, "done");
  // clean up
  const cleaned = { ...out, longTerm: out.longTerm.filter(g => g.id !== goal.id) };
  writeGoals(GOALS_PATH, cleaned);
  console.log("PASS: testUpdateGoalStatus");
}

function testRejectsWrongArgCount() {
  assert.throws(() => run("update_goal_status.js", ["only-one"]));
  console.log("PASS: testRejectsWrongArgCount");
}

testRemoveChore();
testUpdateGoalStatus();
testRejectsWrongArgCount();
console.log("PASS: all assistant destructive-action tests");
