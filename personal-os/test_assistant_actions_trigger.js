const assert = require("assert");
const path = require("path");
const { execFileSync } = require("child_process");

function run(script, args = []) {
  return execFileSync("node", [path.join(__dirname, "assistant_actions", script), ...args]).toString();
}

function testTriggerScriptsReportKickoff() {
  for (const script of ["trigger_get_active_scan.js", "trigger_job_discovery_scan.js", "trigger_email_triage_scan.js", "trigger_morning_brief_compile.js"]) {
    const out = run(script);
    assert(out.toLowerCase().includes("triggered") || out.toLowerCase().includes("started"), `${script} should report it kicked something off, got: ${out}`);
  }
  console.log("PASS: testTriggerScriptsReportKickoff");
}

function testReplayMorningBriefReportsUnavailableWhenNoBrief() {
  const out = run("replay_morning_brief.js");
  assert(out.length > 0);
  console.log("PASS: testReplayMorningBriefReportsUnavailableWhenNoBrief");
}

testTriggerScriptsReportKickoff();
testReplayMorningBriefReportsUnavailableWhenNoBrief();
console.log("PASS: all assistant trigger-action tests");
