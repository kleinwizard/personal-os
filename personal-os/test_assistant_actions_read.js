const assert = require("assert");
const path = require("path");
const { execFileSync } = require("child_process");

function run(script, args = []) {
  return execFileSync("node", [path.join(__dirname, "assistant_actions", script), ...args]).toString();
}

function testGetGoalsProgressReturnsJson() {
  const out = JSON.parse(run("get_goals_progress.js"));
  assert(Array.isArray(out.longTerm));
  console.log("PASS: testGetGoalsProgressReturnsJson");
}

function testGetChoreStatusIncludesStreaks() {
  const out = JSON.parse(run("get_chore_status.js"));
  assert(Array.isArray(out.chores));
  if (out.chores.length > 0) {
    assert("dueStatus" in out.chores[0]);
    assert("longestStreak" in out.chores[0]);
  }
  console.log("PASS: testGetChoreStatusIncludesStreaks");
}

function testGetProjectsStatusReturnsJson() {
  const out = JSON.parse(run("get_projects_status.js"));
  assert(Array.isArray(out.projects));
  console.log("PASS: testGetProjectsStatusReturnsJson");
}

function testGetEmailTriageSummaryReturnsJson() {
  const out = JSON.parse(run("get_email_triage_summary.js"));
  assert("available" in out);
  console.log("PASS: testGetEmailTriageSummaryReturnsJson");
}

function testGetJobPipelineStatusReturnsJson() {
  const out = JSON.parse(run("get_job_pipeline_status.js"));
  assert("available" in out);
  console.log("PASS: testGetJobPipelineStatusReturnsJson");
}

function testGetJobDiscoveryCandidatesReturnsJson() {
  const out = JSON.parse(run("get_job_discovery_candidates.js"));
  assert("available" in out);
  console.log("PASS: testGetJobDiscoveryCandidatesReturnsJson");
}

function testGetNetworkingLogReturnsJson() {
  const out = JSON.parse(run("get_networking_log.js"));
  assert(Array.isArray(out));
  console.log("PASS: testGetNetworkingLogReturnsJson");
}

function testGetCorrelationsReturnsJsonArray() {
  const out = JSON.parse(run("get_correlations.js"));
  assert(Array.isArray(out));
  console.log("PASS: testGetCorrelationsReturnsJsonArray");
}

function testRejectsUnexpectedArgs() {
  assert.throws(() => run("get_goals_progress.js", ["extra"]));
  console.log("PASS: testRejectsUnexpectedArgs");
}

testGetGoalsProgressReturnsJson();
testGetChoreStatusIncludesStreaks();
testGetProjectsStatusReturnsJson();
testGetEmailTriageSummaryReturnsJson();
testGetJobPipelineStatusReturnsJson();
testGetJobDiscoveryCandidatesReturnsJson();
testGetNetworkingLogReturnsJson();
testGetCorrelationsReturnsJsonArray();
testRejectsUnexpectedArgs();
console.log("PASS: all assistant read-action tests");
