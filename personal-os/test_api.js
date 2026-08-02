// personal-os/test_api.js
const assert = require("assert");
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createServer } = require("./server");

const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "personal-os-api-test-"));
const GOALS_PATH = path.join(TMP_DIR, "goals.json");
const PROJECTS_PATH = path.join(TMP_DIR, "projects.json");
const EVENTS_PATH = path.join(TMP_DIR, "events.json");
const JOB_DISCOVERY_CANDIDATES_PATH = path.join(TMP_DIR, "candidates.json");
const CHORES_PATH = path.join(TMP_DIR, "chores.json");
const EMAIL_TRIAGE_PATH = path.join(TMP_DIR, "email_triage.json");
const MORNING_BRIEF_PATH = path.join(TMP_DIR, "morning_brief.json");
const WEEKLY_RETRO_PATH = path.join(TMP_DIR, "weekly_retro.json");
const NETWORKING_CSV_PATH = path.join(TMP_DIR, "networking.csv");
const NETWORKING_REMINDERS_PATH = path.join(TMP_DIR, "networking_reminders.json");
const FIXTURE_TRACKER = path.join(__dirname, "fixtures", "sample_tracker.csv");
const NETWORKING_CSV_HEADER = "contact_name,company,role_title,date,channel,summary,follow_up_needed,next_step_date,introduced_by,introduced_to\r\n";

function request(server, method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const payload = body !== undefined && body !== null ? JSON.stringify(body) : null;
    const req = http.request(
      {
        host: "127.0.0.1", port: addr.port, path: urlPath, method,
        headers: payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {},
      },
      res => {
        let data = "";
        res.on("data", chunk => { data += chunk; });
        res.on("end", () => resolve({ status: res.statusCode, body: data ? JSON.parse(data) : null }));
      },
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function withServer(fn) {
  const server = createServer({
    goalsPath: GOALS_PATH, projectsPath: PROJECTS_PATH, jobSearchTrackerPath: FIXTURE_TRACKER,
    eventsPath: EVENTS_PATH, choresPath: CHORES_PATH, emailTriagePath: EMAIL_TRIAGE_PATH,
    morningBriefPath: MORNING_BRIEF_PATH, jobDiscoveryCandidatesPath: JOB_DISCOVERY_CANDIDATES_PATH,
    networkingCsvPath: NETWORKING_CSV_PATH, networkingRemindersPath: NETWORKING_REMINDERS_PATH,
    weeklyRetroPath: WEEKLY_RETRO_PATH,
  }).listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  try {
    await fn(server);
  } finally {
    server.close();
  }
}

async function testGetSummaryShape() {
  await withServer(async server => {
    const res = await request(server, "GET", "/api/summary");
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.jobSearch.available, true);
    assert.strictEqual(res.body.jobSearch.totalActive, 3);
    assert.strictEqual(res.body.goals.activeCount, 0);
    assert.strictEqual(res.body.projects.activeCount, 0);
  });
  console.log("PASS: testGetSummaryShape");
}

async function testAddGoalThenAppearsInSummary() {
  await withServer(async server => {
    const addRes = await request(server, "POST", "/api/goals/long-term", { title: "Ship Dawn", notes: "" });
    assert.strictEqual(addRes.status, 200);
    assert.strictEqual(addRes.body.longTerm.length, 1);
    const summaryRes = await request(server, "GET", "/api/summary");
    assert.strictEqual(summaryRes.body.goals.activeCount, 1);
  });
  console.log("PASS: testAddGoalThenAppearsInSummary");
}

async function testInvalidStatusReturns400() {
  await withServer(async server => {
    const addRes = await request(server, "POST", "/api/goals/long-term", { title: "X", notes: "" });
    const id = addRes.body.longTerm[0].id;
    const res = await request(server, "POST", `/api/goals/long-term/${id}/status`, { status: "bogus" });
    assert.strictEqual(res.status, 400);
  });
  console.log("PASS: testInvalidStatusReturns400");
}

async function testAddProject() {
  await withServer(async server => {
    const res = await request(server, "POST", "/api/projects", { title: "Somewhere", notes: "Pitch stage" });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.projects.length, 1);
    assert.strictEqual(res.body.projects[0].title, "Somewhere");
  });
  console.log("PASS: testAddProject");
}

async function testGetJobSearchDetail() {
  await withServer(async server => {
    const res = await request(server, "GET", "/api/job-search");
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.rows.length, 4);
  });
  console.log("PASS: testGetJobSearchDetail");
}

async function testGetEventsWhenUnavailable() {
  await withServer(async server => {
    const summaryRes = await request(server, "GET", "/api/summary");
    assert.strictEqual(summaryRes.body.events.available, false);
    const eventsRes = await request(server, "GET", "/api/events");
    assert.strictEqual(eventsRes.body.available, false);
  });
  console.log("PASS: testGetEventsWhenUnavailable");
}

async function testGetEventsWhenAvailable() {
  fs.writeFileSync(EVENTS_PATH, JSON.stringify({
    scannedAt: "2026-07-21T18:00:00-07:00",
    weekOf: "2026-07-20",
    events: [
      { title: "Test Rave", category: "rave", date: "2026-07-24", time: "22:00", location: "Some Club", link: "https://example.com", note: "matches taste" },
    ],
  }));
  await withServer(async server => {
    const summaryRes = await request(server, "GET", "/api/summary");
    assert.strictEqual(summaryRes.body.events.available, true);
    assert.strictEqual(summaryRes.body.events.count, 1);
    assert.strictEqual(summaryRes.body.events.weekOf, "2026-07-20");
    const eventsRes = await request(server, "GET", "/api/events");
    assert.strictEqual(eventsRes.body.events[0].title, "Test Rave");
  });
  fs.unlinkSync(EVENTS_PATH);
  console.log("PASS: testGetEventsWhenAvailable");
}

async function testGetJobDiscoveryWhenUnavailable() {
  await withServer(async server => {
    const summaryRes = await request(server, "GET", "/api/summary");
    assert.strictEqual(summaryRes.body.jobDiscovery.available, false);
    assert.strictEqual(summaryRes.body.jobDiscovery.newCount, 0);
    const discoveryRes = await request(server, "GET", "/api/job-discovery");
    assert.strictEqual(discoveryRes.body.available, false);
    assert.deepStrictEqual(discoveryRes.body.candidates, []);
  });
  console.log("PASS: testGetJobDiscoveryWhenUnavailable");
}

async function testGetJobDiscoveryWhenAvailable() {
  fs.writeFileSync(JOB_DISCOVERY_CANDIDATES_PATH, JSON.stringify({
    candidates: [
      { id: "c1", company: "Farsight AI", role: "Strategy Intern", url: "https://example.com/1", category: "strategy_ops", foundAt: "2026-07-23", status: "new" },
      { id: "c2", company: "Old Co", role: "GTM Intern", url: "https://example.com/2", category: "gtm", foundAt: "2026-07-10", status: "promoted" },
    ],
  }));
  await withServer(async server => {
    const summaryRes = await request(server, "GET", "/api/summary");
    assert.strictEqual(summaryRes.body.jobDiscovery.available, true);
    assert.strictEqual(summaryRes.body.jobDiscovery.newCount, 1);
    const discoveryRes = await request(server, "GET", "/api/job-discovery");
    assert.strictEqual(discoveryRes.body.candidates.length, 2);
  });
  fs.unlinkSync(JOB_DISCOVERY_CANDIDATES_PATH);
  console.log("PASS: testGetJobDiscoveryWhenAvailable");
}

async function testPromoteJobDiscoveryCandidate() {
  const candPath = path.join(TMP_DIR, "promote_candidates.json");
  const trackerPath = path.join(TMP_DIR, "promote_tracker.csv");
  fs.writeFileSync(candPath, JSON.stringify({
    candidates: [
      { id: "cand-test-1", company: "TestCo", role: "Intern", url: "https://example.com/x", category: "gtm", foundAt: "2026-07-20", status: "new" },
    ],
  }));
  fs.writeFileSync(trackerPath, "company,role,url,platform,category,status,date_added,date_applied,resume_file,cover_letter_file,notes\n");
  const server = createServer({
    goalsPath: GOALS_PATH, projectsPath: PROJECTS_PATH, jobSearchTrackerPath: trackerPath,
    eventsPath: EVENTS_PATH, choresPath: CHORES_PATH, emailTriagePath: EMAIL_TRIAGE_PATH,
    morningBriefPath: MORNING_BRIEF_PATH, jobDiscoveryCandidatesPath: candPath,
  }).listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  try {
    const res = await request(server, "POST", "/api/job-discovery/cand-test-1/promote");
    assert.strictEqual(res.status, 200);
    const updatedCandidates = JSON.parse(fs.readFileSync(candPath, "utf8"));
    assert.strictEqual(updatedCandidates.candidates[0].status, "promoted");
    const trackerContent = fs.readFileSync(trackerPath, "utf8");
    assert.ok(trackerContent.includes("TestCo"), "tracker.csv should gain a to_apply row for the promoted candidate");
  } finally {
    server.close();
  }
  console.log("PASS: testPromoteJobDiscoveryCandidate");
}

async function testDismissJobDiscoveryCandidate() {
  const candPath = path.join(TMP_DIR, "dismiss_candidates.json");
  fs.writeFileSync(candPath, JSON.stringify({
    candidates: [
      { id: "cand-test-2", company: "OtherCo", role: "Intern", url: "https://example.com/y", category: "gtm", foundAt: "2026-07-20", status: "new" },
    ],
  }));
  const server = createServer({
    goalsPath: GOALS_PATH, projectsPath: PROJECTS_PATH, jobSearchTrackerPath: FIXTURE_TRACKER,
    eventsPath: EVENTS_PATH, choresPath: CHORES_PATH, emailTriagePath: EMAIL_TRIAGE_PATH,
    morningBriefPath: MORNING_BRIEF_PATH, jobDiscoveryCandidatesPath: candPath,
  }).listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  try {
    const res = await request(server, "POST", "/api/job-discovery/cand-test-2/dismiss");
    assert.strictEqual(res.status, 200);
    const updatedCandidates = JSON.parse(fs.readFileSync(candPath, "utf8"));
    assert.strictEqual(updatedCandidates.candidates[0].status, "dismissed");
  } finally {
    server.close();
  }
  console.log("PASS: testDismissJobDiscoveryCandidate");
}

async function testPromoteDismissRejectUnsafeId() {
  await withServer(async server => {
    const promoteRes = await request(server, "POST", encodeURI("/api/job-discovery/cand-1;rm -rf/promote"));
    assert.strictEqual(promoteRes.status, 400);
    const dismissRes = await request(server, "POST", encodeURI("/api/job-discovery/cand-1 && echo pwned/dismiss"));
    assert.strictEqual(dismissRes.status, 400);
  });
  console.log("PASS: testPromoteDismissRejectUnsafeId");
}

// Regression test for argv flag-smuggling: an id that is itself shaped like
// one of the CLI's own flags (e.g. "--tracker-file") must never reach
// execFile as a positional argument, since promote_candidate.js/
// dismiss_candidate.js locate their flags with args.indexOf(...) + splice
// (not a real argv parser) and would bind the server's own --tracker-file/
// --candidates-file value to the wrong thing.
async function testPromoteDismissRejectFlagShapedId() {
  await withServer(async server => {
    const promoteRes = await request(server, "POST", "/api/job-discovery/--tracker-file/promote");
    assert.strictEqual(promoteRes.status, 400);
    const dismissRes = await request(server, "POST", "/api/job-discovery/--candidates-file/dismiss");
    assert.strictEqual(dismissRes.status, 400);
    // A leading hyphen anywhere, not just the full flag name, must also be rejected.
    const leadingHyphenRes = await request(server, "POST", "/api/job-discovery/-cand-1/promote");
    assert.strictEqual(leadingHyphenRes.status, 400);
  });
  console.log("PASS: testPromoteDismissRejectFlagShapedId");
}

// The apply flow's real runner spawns `claude -p` to drive a live browser —
// never invoke that from a test. These tests inject config.runApplyFlow (a
// stub) the same way other tests inject file paths, and assert the route's
// own wiring: id validation, candidate lookup, and response/error shape.
async function testApplyRejectsFlagShapedId() {
  await withServer(async server => {
    const res = await request(server, "POST", "/api/job-discovery/--tracker-file/apply");
    assert.strictEqual(res.status, 400);
  });
  console.log("PASS: testApplyRejectsFlagShapedId");
}

async function testApplyReturns404ForUnknownCandidate() {
  const candPath = path.join(TMP_DIR, "apply_404_candidates.json");
  fs.writeFileSync(candPath, JSON.stringify({ candidates: [] }));
  const server = createServer({
    goalsPath: GOALS_PATH, projectsPath: PROJECTS_PATH, jobSearchTrackerPath: FIXTURE_TRACKER,
    eventsPath: EVENTS_PATH, choresPath: CHORES_PATH, emailTriagePath: EMAIL_TRIAGE_PATH,
    morningBriefPath: MORNING_BRIEF_PATH, jobDiscoveryCandidatesPath: candPath,
    runApplyFlow: async () => { throw new Error("should not be called for an unknown candidate"); },
  }).listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  try {
    const res = await request(server, "POST", "/api/job-discovery/cand-does-not-exist/apply");
    assert.strictEqual(res.status, 404);
  } finally {
    server.close();
  }
  console.log("PASS: testApplyReturns404ForUnknownCandidate");
}

async function testApplyInvokesRunnerWithCandidateAndReturnsResult() {
  const candPath = path.join(TMP_DIR, "apply_ok_candidates.json");
  fs.writeFileSync(candPath, JSON.stringify({
    candidates: [
      { id: "cand-apply-1", company: "Farsight AI", role: "Strategy Intern", url: "https://example.com/apply-1", category: "strategy_ops", foundAt: "2026-07-20", status: "new" },
    ],
  }));
  let receivedCandidate = null;
  const server = createServer({
    goalsPath: GOALS_PATH, projectsPath: PROJECTS_PATH, jobSearchTrackerPath: FIXTURE_TRACKER,
    eventsPath: EVENTS_PATH, choresPath: CHORES_PATH, emailTriagePath: EMAIL_TRIAGE_PATH,
    morningBriefPath: MORNING_BRIEF_PATH, jobDiscoveryCandidatesPath: candPath,
    runApplyFlow: async candidate => {
      receivedCandidate = candidate;
      return {
        summary: "Filled the form, found a warm-ish contact suggestion.",
        resumeFile: "job-search/resumes/Farsight AI - Strategy Intern.docx",
        coverLetterFile: "job-search/cover_letters/Farsight AI - Strategy Intern.docx",
        warmContact: null,
        recruiterSuggestion: "Jamie Rivera, Talent @ Farsight AI (found via search)",
      };
    },
  }).listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  try {
    const res = await request(server, "POST", "/api/job-discovery/cand-apply-1/apply");
    assert.strictEqual(res.status, 200);
    assert.strictEqual(receivedCandidate.company, "Farsight AI", "the runner should receive the full candidate record, not just the id");
    assert.strictEqual(receivedCandidate.url, "https://example.com/apply-1");
    assert.strictEqual(res.body.resumeFile, "job-search/resumes/Farsight AI - Strategy Intern.docx");
    assert.strictEqual(res.body.recruiterSuggestion, "Jamie Rivera, Talent @ Farsight AI (found via search)");
  } finally {
    server.close();
  }
  console.log("PASS: testApplyInvokesRunnerWithCandidateAndReturnsResult");
}

async function testApplyPropagatesRunnerErrorAs502() {
  const candPath = path.join(TMP_DIR, "apply_error_candidates.json");
  fs.writeFileSync(candPath, JSON.stringify({
    candidates: [
      { id: "cand-apply-err", company: "Broken Co", role: "Intern", url: "https://example.com/broken", category: "gtm", foundAt: "2026-07-20", status: "new" },
    ],
  }));
  const server = createServer({
    goalsPath: GOALS_PATH, projectsPath: PROJECTS_PATH, jobSearchTrackerPath: FIXTURE_TRACKER,
    eventsPath: EVENTS_PATH, choresPath: CHORES_PATH, emailTriagePath: EMAIL_TRIAGE_PATH,
    morningBriefPath: MORNING_BRIEF_PATH, jobDiscoveryCandidatesPath: candPath,
    runApplyFlow: async () => { throw new Error("posting page timed out"); },
  }).listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  try {
    const res = await request(server, "POST", "/api/job-discovery/cand-apply-err/apply");
    assert.strictEqual(res.status, 502);
    assert.ok(res.body.error.includes("timed out"));
  } finally {
    server.close();
  }
  console.log("PASS: testApplyPropagatesRunnerErrorAs502");
}

async function testMarkAppliedAddsSubmittedRowAndPromotesCandidate() {
  const candPath = path.join(TMP_DIR, "mark_applied_candidates.json");
  const trackerPath = path.join(TMP_DIR, "mark_applied_tracker.csv");
  fs.writeFileSync(candPath, JSON.stringify({
    candidates: [
      { id: "cand-mark-1", company: "Profound", role: "GTM Strategy & Operations", url: "https://example.com/mark-1", category: "gtm", foundAt: "2026-07-20", status: "new" },
    ],
  }));
  fs.writeFileSync(trackerPath, "company,role,url,platform,category,status,date_added,date_applied,resume_file,cover_letter_file,notes\n");
  const server = createServer({
    goalsPath: GOALS_PATH, projectsPath: PROJECTS_PATH, jobSearchTrackerPath: trackerPath,
    eventsPath: EVENTS_PATH, choresPath: CHORES_PATH, emailTriagePath: EMAIL_TRIAGE_PATH,
    morningBriefPath: MORNING_BRIEF_PATH, jobDiscoveryCandidatesPath: candPath,
  }).listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  try {
    const res = await request(server, "POST", "/api/job-discovery/cand-mark-1/mark-applied", {
      resumeFile: "job-search/resumes/Profound - GTM Strategy & Operations.docx",
      coverLetterFile: "job-search/cover_letters/Profound - GTM Strategy & Operations.docx",
    });
    assert.strictEqual(res.status, 200);
    const trackerContent = fs.readFileSync(trackerPath, "utf8");
    assert.ok(trackerContent.includes("Profound") && trackerContent.includes("submitted"), "tracker should gain a submitted row");
    const updatedCandidates = JSON.parse(fs.readFileSync(candPath, "utf8"));
    assert.strictEqual(updatedCandidates.candidates[0].status, "promoted", "candidate should leave the Job Discovery new list");
  } finally {
    server.close();
  }
  console.log("PASS: testMarkAppliedAddsSubmittedRowAndPromotesCandidate");
}

async function testMarkAppliedRejectsFlagShapedFilePaths() {
  const candPath = path.join(TMP_DIR, "mark_applied_flagshape_candidates.json");
  const trackerPath = path.join(TMP_DIR, "mark_applied_flagshape_tracker.csv");
  fs.writeFileSync(candPath, JSON.stringify({
    candidates: [
      { id: "cand-mark-2", company: "Profound", role: "GTM Strategy & Operations", url: "https://example.com/mark-2", category: "gtm", foundAt: "2026-07-20", status: "new" },
    ],
  }));
  fs.writeFileSync(trackerPath, "company,role,url,platform,category,status,date_added,date_applied,resume_file,cover_letter_file,notes\n");
  const server = createServer({
    goalsPath: GOALS_PATH, projectsPath: PROJECTS_PATH, jobSearchTrackerPath: trackerPath,
    eventsPath: EVENTS_PATH, choresPath: CHORES_PATH, emailTriagePath: EMAIL_TRIAGE_PATH,
    morningBriefPath: MORNING_BRIEF_PATH, jobDiscoveryCandidatesPath: candPath,
  }).listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  try {
    const res = await request(server, "POST", "/api/job-discovery/cand-mark-2/mark-applied", {
      resumeFile: "--tracker-file", coverLetterFile: "",
    });
    assert.strictEqual(res.status, 400);
    const trackerContent = fs.readFileSync(trackerPath, "utf8");
    assert.strictEqual(trackerContent.split("\n").filter(l => l.trim()).length, 1, "rejected request must not touch the tracker");
  } finally {
    server.close();
  }
  console.log("PASS: testMarkAppliedRejectsFlagShapedFilePaths");
}

async function testUpdateJobSearchStatus() {
  const trackerPath = path.join(TMP_DIR, "status_update_tracker.csv");
  fs.writeFileSync(trackerPath,
    "company,role,url,platform,category,status,date_added,date_applied,resume_file,cover_letter_file,notes\n" +
    "TestCo,Intern,https://example.com/status-test,greenhouse,gtm,to_apply,2026-07-20,,,,\n");
  const server = createServer({
    goalsPath: GOALS_PATH, projectsPath: PROJECTS_PATH, jobSearchTrackerPath: trackerPath,
    eventsPath: EVENTS_PATH, choresPath: CHORES_PATH, emailTriagePath: EMAIL_TRIAGE_PATH,
    morningBriefPath: MORNING_BRIEF_PATH, jobDiscoveryCandidatesPath: JOB_DISCOVERY_CANDIDATES_PATH,
  }).listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  try {
    const res = await request(server, "POST", "/api/job-search/status", { url: "https://example.com/status-test", status: "submitted" });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.byStatus.submitted, 1);
    const badRes = await request(server, "POST", "/api/job-search/status", { url: "https://example.com/status-test", status: "not-a-real-status" });
    assert.strictEqual(badRes.status, 400);
    // Regression: a flag-shaped url must not reach execFile as a positional
    // arg ahead of the server's own --tracker flag.
    const flagShapedRes = await request(server, "POST", "/api/job-search/status", { url: "--tracker", status: "submitted" });
    assert.strictEqual(flagShapedRes.status, 400);
  } finally {
    server.close();
  }
  console.log("PASS: testUpdateJobSearchStatus");
}

async function testGetCorrelationsWhenUnavailable() {
  await withServer(async server => {
    const res = await request(server, "GET", "/api/correlations");
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.available, false);
    assert.deepStrictEqual(res.body.matches, []);
  });
  console.log("PASS: testGetCorrelationsWhenUnavailable");
}

async function testGetCorrelationsFindsMatch() {
  fs.writeFileSync(JOB_DISCOVERY_CANDIDATES_PATH, JSON.stringify({
    candidates: [
      { id: "corr-1", company: "Databricks", role: "PM Intern", url: "https://example.com/corr", category: "apm", foundAt: "2026-07-24", status: "new" },
      { id: "corr-2", company: "No Contact Co", role: "Ops Intern", url: "https://example.com/corr2", category: "gtm", foundAt: "2026-07-24", status: "new" },
    ],
  }));
  fs.writeFileSync(NETWORKING_CSV_PATH, NETWORKING_CSV_HEADER +
    "Jamie Rivera,Databricks Inc.,Strategy Associate,2026-06-10,coffee chat,\"chat\",false,,,\r\n");
  await withServer(async server => {
    const res = await request(server, "GET", "/api/correlations");
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.available, true);
    assert.strictEqual(res.body.matches.length, 1);
    assert.strictEqual(res.body.matches[0].candidateId, "corr-1");
    assert.strictEqual(res.body.matches[0].contactName, "Jamie Rivera");
  });
  fs.unlinkSync(JOB_DISCOVERY_CANDIDATES_PATH);
  fs.unlinkSync(NETWORKING_CSV_PATH);
  console.log("PASS: testGetCorrelationsFindsMatch");
}

async function testGetNetworkingWhenUnavailable() {
  await withServer(async server => {
    const res = await request(server, "GET", "/api/networking");
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.available, false);
    assert.deepStrictEqual(res.body.contacts, []);
    const summaryRes = await request(server, "GET", "/api/summary");
    assert.strictEqual(summaryRes.body.networking.available, false);
    assert.strictEqual(summaryRes.body.networking.dueCount, 0);
  });
  console.log("PASS: testGetNetworkingWhenUnavailable");
}

async function testAddNetworkingEntryThenAppearsInLog() {
  fs.writeFileSync(NETWORKING_CSV_PATH, NETWORKING_CSV_HEADER);
  await withServer(async server => {
    const addRes = await request(server, "POST", "/api/networking", {
      contact_name: "Jamie Rivera", company: "Example Co", channel: "coffee chat",
      summary: "Talked about renewal ops", introduced_by: "",
    });
    assert.strictEqual(addRes.status, 200);
    assert.strictEqual(addRes.body.contacts.length, 1);
    assert.strictEqual(addRes.body.contacts[0].contact_name, "Jamie Rivera");
    assert.strictEqual(addRes.body.contacts[0].company, "Example Co");
    assert.ok(addRes.body.contacts[0].id, "row should carry a stable id");
    assert.ok(addRes.body.contacts[0].stages, "row should carry computed reminder stages");
    assert.strictEqual(addRes.body.contacts[0].stages.thankYou, "not_yet_due", "freshly logged conversation shouldn't be due yet");
  });
  fs.unlinkSync(NETWORKING_CSV_PATH);
  console.log("PASS: testAddNetworkingEntryThenAppearsInLog");
}

async function testAddNetworkingEntryRejectsMissingRequiredField() {
  fs.writeFileSync(NETWORKING_CSV_PATH, NETWORKING_CSV_HEADER);
  await withServer(async server => {
    const res = await request(server, "POST", "/api/networking", {
      contact_name: "", company: "Example Co", channel: "coffee chat", summary: "x",
    });
    assert.strictEqual(res.status, 400);
  });
  fs.unlinkSync(NETWORKING_CSV_PATH);
  console.log("PASS: testAddNetworkingEntryRejectsMissingRequiredField");
}

// Regression: any of the five free-text fields could be flag-shaped
// (e.g. "--file") and must not reach execFile as a positional arg ahead of
// the server's own --file flag in the add_networking_entry.js invocation.
async function testAddNetworkingEntryRejectsFlagShapedField() {
  fs.writeFileSync(NETWORKING_CSV_PATH, NETWORKING_CSV_HEADER);
  await withServer(async server => {
    const res = await request(server, "POST", "/api/networking", {
      contact_name: "--file", company: "Example Co", channel: "coffee chat", summary: "x",
    });
    assert.strictEqual(res.status, 400);
    const res2 = await request(server, "POST", "/api/networking", {
      contact_name: "Jamie", company: "Example Co", channel: "coffee chat", summary: "x", introduced_by: "--file",
    });
    assert.strictEqual(res2.status, 400);
    const readBack = fs.readFileSync(NETWORKING_CSV_PATH, "utf8");
    assert.strictEqual(readBack.trim(), NETWORKING_CSV_HEADER.trim(), "rejected requests must not touch the CSV");
  });
  fs.unlinkSync(NETWORKING_CSV_PATH);
  console.log("PASS: testAddNetworkingEntryRejectsFlagShapedField");
}

async function testNetworkingReminderAcknowledgeAndDismiss() {
  fs.writeFileSync(NETWORKING_CSV_PATH,
    NETWORKING_CSV_HEADER + "Old Contact,Old Co,,2020-01-01,coffee chat,Long ago chat,false,,,\r\n");
  await withServer(async server => {
    const getRes = await request(server, "GET", "/api/networking");
    const contact = getRes.body.contacts[0];
    assert.strictEqual(contact.stages.thankYou, "due", "conversation from long ago should already be past every stage");

    const ackRes = await request(server, "POST", `/api/networking/${encodeURIComponent(contact.id)}/thankYou/status`, { status: "acknowledged" });
    assert.strictEqual(ackRes.status, 200);
    const afterAck = ackRes.body.contacts.find(c => c.id === contact.id);
    assert.strictEqual(afterAck.stages.thankYou, "acknowledged");
    assert.strictEqual(afterAck.stages.twoWeek, "due", "other stages remain independently due");

    const dismissRes = await request(server, "POST", `/api/networking/${encodeURIComponent(contact.id)}/twoWeek/status`, { status: "dismissed" });
    const afterDismiss = dismissRes.body.contacts.find(c => c.id === contact.id);
    assert.strictEqual(afterDismiss.stages.twoWeek, "dismissed");

    const badStageRes = await request(server, "POST", `/api/networking/${encodeURIComponent(contact.id)}/yearly/status`, { status: "acknowledged" });
    assert.strictEqual(badStageRes.status, 400);
  });
  fs.unlinkSync(NETWORKING_CSV_PATH);
  fs.rmSync(NETWORKING_REMINDERS_PATH, { force: true });
  console.log("PASS: testNetworkingReminderAcknowledgeAndDismiss");
}

async function testChoresLifecycle() {
  await withServer(async server => {
    const emptyRes = await request(server, "GET", "/api/chores");
    assert.strictEqual(emptyRes.status, 200);
    assert.deepStrictEqual(emptyRes.body.chores, []);

    const addRes = await request(server, "POST", "/api/chores", { name: "Water plants", intervalDays: 3 });
    assert.strictEqual(addRes.status, 200);
    assert.strictEqual(addRes.body.chores.length, 1);
    const id = addRes.body.chores[0].id;

    const summaryRes = await request(server, "GET", "/api/summary");
    assert.strictEqual(summaryRes.body.chores.totalActive, 1);

    const doneRes = await request(server, "POST", `/api/chores/${id}/done`, {});
    assert.strictEqual(doneRes.status, 200);
    assert.strictEqual(doneRes.body.chores[0].streak, 1);

    const deleteRes = await request(server, "DELETE", `/api/chores/${id}`);
    assert.strictEqual(deleteRes.status, 200);
    assert.strictEqual(deleteRes.body.chores.length, 0);
  });
  console.log("PASS: testChoresLifecycle");
}

async function testChoresDoneUnknownIdReturns400() {
  await withServer(async server => {
    const res = await request(server, "POST", "/api/chores/nope/done", {});
    assert.strictEqual(res.status, 400);
  });
  console.log("PASS: testChoresDoneUnknownIdReturns400");
}

async function testEmailTriageWhenUnavailable() {
  await withServer(async server => {
    const summaryRes = await request(server, "GET", "/api/summary");
    assert.strictEqual(summaryRes.body.emailTriage.available, false);
    const triageRes = await request(server, "GET", "/api/email-triage");
    assert.strictEqual(triageRes.body.available, false);
  });
  console.log("PASS: testEmailTriageWhenUnavailable");
}

async function testEmailTriageStatusUpdates() {
  fs.writeFileSync(EMAIL_TRIAGE_PATH, JSON.stringify({
    lastScanAt: "2026-07-23T09:00:00Z", lastJudgmentAt: "2026-07-23T09:00:00Z",
    summary: { headline: "1 needs attention", topItems: [], generatedAt: "2026-07-23T09:00:00Z" },
    sentTracking: [{ id: "s1", threadId: "t1", to: "x@corp.com", subject: "Hi", sentAt: "2026-07-10", gmailLink: "https://mail.google.com/x", status: "awaiting_reply" }],
    inboundTracking: [],
  }));
  await withServer(async server => {
    const summaryRes = await request(server, "GET", "/api/summary");
    assert.strictEqual(summaryRes.body.emailTriage.available, true);
    assert.strictEqual(summaryRes.body.emailTriage.needsAttentionCount, 1);
    const statusRes = await request(server, "POST", "/api/email-triage/sent/s1/status", { status: "dismissed" });
    assert.strictEqual(statusRes.status, 200);
    assert.strictEqual(statusRes.body.sentTracking[0].status, "dismissed");
    const onDisk = JSON.parse(fs.readFileSync(EMAIL_TRIAGE_PATH, "utf8"));
    assert.strictEqual(onDisk.available, undefined, "the computed 'available' field must never be persisted to disk");
  });
  fs.unlinkSync(EMAIL_TRIAGE_PATH);
  console.log("PASS: testEmailTriageStatusUpdates");
}

async function testMorningBriefWhenUnavailable() {
  await withServer(async server => {
    const summaryRes = await request(server, "GET", "/api/summary");
    assert.strictEqual(summaryRes.body.morningBrief.available, false);
    assert.strictEqual(summaryRes.body.morningBrief.ready, false);
    const playRes = await request(server, "POST", "/api/morning-brief/play", {});
    assert.strictEqual(playRes.status, 404);
  });
  console.log("PASS: testMorningBriefWhenUnavailable");
}

async function testMorningBriefPlayFallsBackWithoutApiKey() {
  const savedKey = process.env.ELEVENLABS_API_KEY;
  delete process.env.ELEVENLABS_API_KEY;
  const today = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(MORNING_BRIEF_PATH, JSON.stringify({
    compiledAt: `${today}T06:00:00-07:00`, dateFor: today,
    script: "Morning, Aiden. Nothing urgent.",
    sections: { emailHeadline: null, newJobsCount: 0, weatherSummary: "62F" },
  }));
  await withServer(async server => {
    const summaryRes = await request(server, "GET", "/api/summary");
    assert.strictEqual(summaryRes.body.morningBrief.ready, true);
    const playRes = await request(server, "POST", "/api/morning-brief/play", {});
    assert.strictEqual(playRes.status, 200);
    assert.strictEqual(playRes.body.audioAvailable, false);
    assert.strictEqual(playRes.body.script, "Morning, Aiden. Nothing urgent.");
  });
  fs.unlinkSync(MORNING_BRIEF_PATH);
  if (savedKey) process.env.ELEVENLABS_API_KEY = savedKey;
  console.log("PASS: testMorningBriefPlayFallsBackWithoutApiKey");
}

async function testWeeklyRetroWhenUnavailable() {
  await withServer(async server => {
    const res = await request(server, "GET", "/api/weekly-retro");
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.available, false);
  });
  console.log("PASS: testWeeklyRetroWhenUnavailable");
}

async function testWeeklyRetroWhenAvailable() {
  fs.writeFileSync(WEEKLY_RETRO_PATH, JSON.stringify({
    compiledAt: "2026-07-26T18:00:00-07:00", weekOf: "2026-07-20", weekEndDate: "2026-07-26",
    summary: "Quiet week: no applications submitted, 3 new candidates found (mostly gtm).",
    applications: { submittedThisWeek: 0, responsesThisWeek: 0, byStatus: {} },
    chores: { maintained: [], broken: [] },
    networking: { cameDue: 0, actedOn: 0 },
    jobDiscovery: { total: 3, byCategory: { gtm: 3 } },
  }));
  await withServer(async server => {
    const res = await request(server, "GET", "/api/weekly-retro");
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.available, true);
    assert.strictEqual(res.body.jobDiscovery.total, 3);
  });
  fs.unlinkSync(WEEKLY_RETRO_PATH);
  console.log("PASS: testWeeklyRetroWhenAvailable");
}

(async () => {
  await testGetSummaryShape();
  await testAddGoalThenAppearsInSummary();
  await testInvalidStatusReturns400();
  await testAddProject();
  await testGetJobSearchDetail();
  await testGetEventsWhenUnavailable();
  await testGetEventsWhenAvailable();
  await testGetJobDiscoveryWhenUnavailable();
  await testGetJobDiscoveryWhenAvailable();
  await testGetCorrelationsWhenUnavailable();
  await testGetCorrelationsFindsMatch();
  await testPromoteJobDiscoveryCandidate();
  await testDismissJobDiscoveryCandidate();
  await testPromoteDismissRejectUnsafeId();
  await testPromoteDismissRejectFlagShapedId();
  await testApplyRejectsFlagShapedId();
  await testApplyReturns404ForUnknownCandidate();
  await testApplyInvokesRunnerWithCandidateAndReturnsResult();
  await testApplyPropagatesRunnerErrorAs502();
  await testMarkAppliedAddsSubmittedRowAndPromotesCandidate();
  await testMarkAppliedRejectsFlagShapedFilePaths();
  await testUpdateJobSearchStatus();
  await testGetNetworkingWhenUnavailable();
  await testAddNetworkingEntryThenAppearsInLog();
  await testAddNetworkingEntryRejectsMissingRequiredField();
  await testAddNetworkingEntryRejectsFlagShapedField();
  await testNetworkingReminderAcknowledgeAndDismiss();
  await testChoresLifecycle();
  await testChoresDoneUnknownIdReturns400();
  await testEmailTriageWhenUnavailable();
  await testEmailTriageStatusUpdates();
  await testMorningBriefWhenUnavailable();
  await testMorningBriefPlayFallsBackWithoutApiKey();
  await testWeeklyRetroWhenUnavailable();
  await testWeeklyRetroWhenAvailable();
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
  console.log("PASS: all api tests");
})();
