// personal-os/test_compute_weekly_retro_aggregates.js
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { run } = require("./compute_weekly_retro_aggregates");

const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "weekly-retro-aggregates-test-"));
const TRACKER_PATH = path.join(TMP_DIR, "tracker.csv");
const CANDIDATES_PATH = path.join(TMP_DIR, "candidates.json");
const NETWORKING_CSV_PATH = path.join(TMP_DIR, "networking.csv");
const CHORES_PATH = path.join(TMP_DIR, "chores.json");
const REMINDERS_PATH = path.join(TMP_DIR, "networking_reminders.json");
const PREVIOUS_RETRO_PATH = path.join(TMP_DIR, "weekly_retro.json");
const OUTPUT_PATH = path.join(TMP_DIR, "weekly_retro_aggregates.json");

const TODAY = "2026-07-26";

function baseConfig(overrides = {}) {
  return {
    trackerPath: TRACKER_PATH, candidatesPath: CANDIDATES_PATH, networkingCsvPath: NETWORKING_CSV_PATH,
    choresPath: CHORES_PATH, remindersPath: REMINDERS_PATH, previousRetroPath: PREVIOUS_RETRO_PATH,
    outputPath: OUTPUT_PATH, today: TODAY,
    ...overrides,
  };
}

function testComputesAggregatesFromFixturesAndWritesOutput() {
  fs.writeFileSync(TRACKER_PATH,
    "company,role,url,platform,category,status,date_added,date_applied,resume_file,cover_letter_file,notes\n" +
    "Acme,Intern,https://example.com/a,greenhouse,gtm,submitted,2026-07-20,2026-07-21,,,\n" +
    "OldCo,Intern,https://example.com/b,greenhouse,gtm,interview,2026-06-01,2026-06-02,,,\n");
  fs.writeFileSync(CANDIDATES_PATH, JSON.stringify({
    candidates: [
      { id: "c1", company: "Farsight", role: "Ops Intern", url: "u1", category: "strategy_ops", foundAt: "2026-07-22", status: "new" },
      { id: "c2", company: "Old", role: "Ops Intern", url: "u2", category: "gtm", foundAt: "2026-07-01", status: "new" },
    ],
  }));
  fs.writeFileSync(NETWORKING_CSV_PATH,
    "contact_name,company,role_title,date,channel,summary,follow_up_needed,next_step_date,introduced_by,introduced_to\n" +
    "Jamie,Ex Co,Associate,2026-07-06,coffee chat,\"chat\",false,,,\n"); // twoWeek due 2026-07-20, in window
  fs.writeFileSync(CHORES_PATH, JSON.stringify({
    chores: [{ name: "Take out trash", intervalDays: 7, completionHistory: ["2026-07-01", "2026-07-08", "2026-07-24"] }],
  }));
  fs.writeFileSync(REMINDERS_PATH, JSON.stringify({ reminders: {}, annotations: {} }));
  if (fs.existsSync(PREVIOUS_RETRO_PATH)) fs.unlinkSync(PREVIOUS_RETRO_PATH);

  const result = run(baseConfig());
  assert.strictEqual(result.weekOf, "2026-07-20");
  assert.strictEqual(result.weekEndDate, "2026-07-26");
  assert.strictEqual(result.applications.submittedThisWeek, 1);
  assert.strictEqual(result.jobDiscovery.total, 1);
  assert.strictEqual(result.jobDiscovery.byCategory.strategy_ops, 1);
  assert.strictEqual(result.networking.cameDue, 1);
  assert.strictEqual(result.networking.actedOn, 0);
  assert.strictEqual(result.chores.broken.length, 1); // gap 2026-07-08 -> 2026-07-24 = 16 days >= 7

  const written = JSON.parse(fs.readFileSync(OUTPUT_PATH, "utf8"));
  assert.strictEqual(written.weekOf, "2026-07-20");
  console.log("PASS: testComputesAggregatesFromFixturesAndWritesOutput");
}

function testMissingPreviousRetroTreatsBaselineAsEmpty() {
  fs.writeFileSync(TRACKER_PATH,
    "company,role,url,platform,category,status,date_added,date_applied,resume_file,cover_letter_file,notes\n" +
    "Acme,Intern,https://example.com/a,greenhouse,gtm,interview,2026-06-01,2026-06-02,,,\n");
  if (fs.existsSync(PREVIOUS_RETRO_PATH)) fs.unlinkSync(PREVIOUS_RETRO_PATH);
  const result = run(baseConfig());
  assert.strictEqual(result.applications.responsesThisWeek, 1, "with no prior snapshot, the full current count is 'new' this week");
  console.log("PASS: testMissingPreviousRetroTreatsBaselineAsEmpty");
}

testComputesAggregatesFromFixturesAndWritesOutput();
testMissingPreviousRetroTreatsBaselineAsEmpty();
fs.rmSync(TMP_DIR, { recursive: true, force: true });
console.log("PASS: all compute_weekly_retro_aggregates tests");
