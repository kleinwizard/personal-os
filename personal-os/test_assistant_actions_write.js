const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

// These action scripts write directly to real production data files (they're
// the live scripts the Assistant chatbot invokes) -- there's no --file
// override, unlike the job-search CLIs. Snapshot + restore around the run so
// this test suite never leaves fake "Test goal from assistant"-style entries
// behind in real data.
const SNAPSHOT_PATHS = [
  path.join(__dirname, "data", "goals.json"),
  path.join(__dirname, "data", "projects.json"),
  path.join(__dirname, "data", "chores.json"),
  path.join(__dirname, "..", "..", "job-search", "job-search", "networking.csv"),
  path.join(__dirname, "..", "..", "job-search", "job-search", "tracker.csv"),
];

function snapshot() {
  return SNAPSHOT_PATHS.map(p => [p, fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null]);
}

function restore(snapshots) {
  for (const [p, content] of snapshots) {
    if (content === null) {
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } else {
      fs.writeFileSync(p, content);
    }
  }
}

function run(script, args = []) {
  return execFileSync("node", [path.join(__dirname, "assistant_actions", script), ...args]).toString();
}

function testAddGoal() {
  const out = JSON.parse(run("add_goal.js", ["Test goal from assistant", ""]));
  assert(out.longTerm.some(g => g.title === "Test goal from assistant"));
  console.log("PASS: testAddGoal");
}

function testAddProject() {
  const out = JSON.parse(run("add_project.js", ["Test project from assistant", ""]));
  assert(out.projects.some(p => p.title === "Test project from assistant"));
  console.log("PASS: testAddProject");
}

function testAddChoreThenMarkDone() {
  const addOut = JSON.parse(run("add_chore.js", ["Assistant test chore", "5"]));
  const chore = addOut.chores.find(c => c.name === "Assistant test chore");
  assert(chore);
  const doneOut = JSON.parse(run("mark_chore_done.js", [chore.id]));
  assert.strictEqual(doneOut.chores.find(c => c.id === chore.id).streak, 1);
  console.log("PASS: testAddChoreThenMarkDone");
}

function testAddAndToggleDailyChecklistItem() {
  const addOut = JSON.parse(run("add_daily_checklist_item.js", ["Assistant test item"]));
  const today = new Date().toISOString().slice(0, 10);
  const idx = addOut.dailyHistory[today].findIndex(i => i.text === "Assistant test item");
  assert(idx >= 0);
  const toggleOut = JSON.parse(run("toggle_daily_checklist_item.js", [String(idx)]));
  assert.strictEqual(toggleOut.dailyHistory[today][idx].done, true);
  console.log("PASS: testAddAndToggleDailyChecklistItem");
}

function testAddNetworkingContact() {
  const out = run("add_networking_contact.js", ["Test Contact", "TestCo", "Recruiter", "email", "Intro chat", ""]);
  assert(out.includes("Test Contact"), `expected confirmation output, got: ${out}`);
  console.log("PASS: testAddNetworkingContact");
}

function testAddJobManually() {
  const out = run("add_job_manually.js", ["Assistant Test Co", "Test Role", "https://example.com/assistant-test", "gtm"]);
  assert(out.includes("Added"), `expected confirmation output, got: ${out}`);
  console.log("PASS: testAddJobManually");
}

function testRejectsWrongArgCount() {
  assert.throws(() => run("add_goal.js", ["only one arg"]));
  console.log("PASS: testRejectsWrongArgCount");
}

const preTestSnapshot = snapshot();
try {
  testAddGoal();
  testAddProject();
  testAddChoreThenMarkDone();
  testAddAndToggleDailyChecklistItem();
  testAddNetworkingContact();
  testAddJobManually();
  testRejectsWrongArgCount();
  console.log("PASS: all assistant write-action tests");
} finally {
  restore(preTestSnapshot);
}
