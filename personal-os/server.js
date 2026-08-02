const http = require("http");
const fs = require("fs");
const path = require("path");
const {
  readGoals, writeGoals, addLongTermGoal, updateLongTermGoalStatus,
  addChecklistItem, toggleChecklistItem,
} = require("./lib/goals_store");
const { readProjects, writeProjects, addProject, updateProjectStatus } = require("./lib/projects_store");
const { readJobSearchSummary } = require("./lib/job_search_reader");
const { readJobDiscoveryCandidates } = require("./lib/job_discovery_reader");
const { readEvents } = require("./lib/events_store");
const { readChores, writeChores, addChore, markChoreDone, removeChore, withDueStatus } = require("./lib/chores_store");
const { readEmailTriage, writeEmailTriage, markSentTrackingStatus, markInboundTrackingStatus, computeNeedsAttention } = require("./lib/email_triage_store");
const { readMorningBrief } = require("./lib/morning_brief_store");
const { readWeeklyRetro } = require("./lib/weekly_retro_store");
const { readWatchdogState, TASK_REGISTRY } = require("./lib/task_health_store");
const { synthesizeSpeech } = require("./lib/elevenlabs_client");
const { readAssistantChat, writeAssistantChat, appendMessage } = require("./lib/assistant_chat_store");
const { readNetworkingLog, networkingRowId } = require("./lib/networking_reader");
const { findCorrelations } = require("./lib/correlations");
const {
  STAGES: NETWORKING_STAGES, readNetworkingReminders, writeNetworkingReminders,
  setStageStatus, computeReminderStatus, getStageAnnotation,
} = require("./lib/networking_reminders_store");
const { execFile } = require("child_process");

const PUBLIC_DIR = path.join(__dirname, "public");
const PORT = 7373;

const DEFAULT_GOALS_PATH = path.join(__dirname, "data", "goals.json");
const DEFAULT_PROJECTS_PATH = path.join(__dirname, "data", "projects.json");
const JOB_SEARCH_REPO_DIR = path.join(__dirname, "..", "..", "job-search", "job-search");
const DEFAULT_JOB_SEARCH_TRACKER_PATH = path.join(JOB_SEARCH_REPO_DIR, "tracker.csv");
const DEFAULT_JOB_DISCOVERY_CANDIDATES_PATH = path.join(JOB_SEARCH_REPO_DIR, "candidates.json");
const PROMOTE_CANDIDATE_CLI = path.join(JOB_SEARCH_REPO_DIR, "promote_candidate.js");
const DISMISS_CANDIDATE_CLI = path.join(JOB_SEARCH_REPO_DIR, "dismiss_candidate.js");
const MARK_APPLIED_CANDIDATE_CLI = path.join(JOB_SEARCH_REPO_DIR, "mark_applied_candidate.js");
const UPDATE_TRACKER_CLI = path.join(JOB_SEARCH_REPO_DIR, "update_tracker.js");
// Raw (uncapped) candidate lookups for the apply flow — job_discovery_reader's
// readJobDiscoveryCandidates caps "new" candidates at 50 for display, which
// must never gate whether a specific candidate id can be looked up by id.
// Required lazily rather than at module load: the sibling job-search checkout
// is optional. A missing one must leave the two job tiles empty, not stop the
// whole dashboard from booting.
let readRawCandidates = null;
try {
  ({ readCandidates: readRawCandidates } = require(path.join(JOB_SEARCH_REPO_DIR, "lib", "candidates_store")));
} catch (err) {
  if (err.code !== "MODULE_NOT_FOUND") throw err;
}
const ADD_NETWORKING_ENTRY_CLI = path.join(JOB_SEARCH_REPO_DIR, "add_networking_entry.js");
const DEFAULT_NETWORKING_CSV_PATH = path.join(JOB_SEARCH_REPO_DIR, "networking.csv");
const DEFAULT_NETWORKING_REMINDERS_PATH = path.join(__dirname, "data", "networking_reminders.json");
// Must start with an alphanumeric — hyphens are valid mid-string (ids look
// like "cand-1784...-jwd6fg"), but a *leading* hyphen would let a value like
// "--tracker-file" pass this check and then get placed as a positional CLI
// arg ahead of the server's own --tracker-file/--candidates-file flag. The
// downstream CLIs parse flags with args.indexOf(...)+splice (not a real
// argv parser), so a flag-shaped positional arg can desync which value each
// flag actually binds to. Rejecting a leading "-" closes that off.
const CANDIDATE_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9-]*$/;
const VALID_TRACKER_STATUSES = [
  "to_apply", "tailoring", "ready_for_review", "submitted", "closed",
  "rejected", "interview", "offer", "needs_review",
];

// Any free-text value that will be placed as a positional argument in a
// runNodeCli(...) call, ahead of the server's own --flag arguments, must be
// rejected if it looks like a flag itself — same reasoning as
// CANDIDATE_ID_RE above and as add_candidate.js's own parseArgs guard
// (`if (!value || value.startsWith("-"))`).
function isFlagLike(value) {
  return typeof value !== "string" || value.startsWith("-");
}
const DEFAULT_EVENTS_PATH = path.join(__dirname, "data", "events.json");
const DEFAULT_CHORES_PATH = path.join(__dirname, "data", "chores.json");
const DEFAULT_EMAIL_TRIAGE_PATH = path.join(__dirname, "data", "email_triage.json");
const DEFAULT_MORNING_BRIEF_PATH = path.join(__dirname, "data", "morning_brief.json");
const DEFAULT_WEEKLY_RETRO_PATH = path.join(__dirname, "data", "weekly_retro.json");
const DEFAULT_TASK_WATCHDOG_PATH = path.join(__dirname, "data", "task_watchdog_state.json");
const DEFAULT_ASSISTANT_CHAT_PATH = path.join(__dirname, "data", "assistant_chat.json");
const ASSISTANT_SYSTEM_PROMPT_PATH = path.join(__dirname, "scripts", "assistant_chat_system_prompt.txt");
const ASSISTANT_ALLOWED_TOOLS = [
  "Read",
  "Bash(node personal-os/assistant_actions/get_goals_progress.js)",
  "Bash(node personal-os/assistant_actions/get_chore_status.js)",
  "Bash(node personal-os/assistant_actions/get_job_pipeline_status.js)",
  "Bash(node personal-os/assistant_actions/get_job_discovery_candidates.js)",
  "Bash(node personal-os/assistant_actions/get_email_triage_summary.js)",
  "Bash(node personal-os/assistant_actions/get_projects_status.js)",
  "Bash(node personal-os/assistant_actions/get_networking_log.js)",
  "Bash(node personal-os/assistant_actions/get_correlations.js)",
  "Bash(node personal-os/assistant_actions/add_goal.js * *)",
  "Bash(node personal-os/assistant_actions/add_project.js * *)",
  "Bash(node personal-os/assistant_actions/add_chore.js * *)",
  "Bash(node personal-os/assistant_actions/add_daily_checklist_item.js *)",
  "Bash(node personal-os/assistant_actions/toggle_daily_checklist_item.js *)",
  "Bash(node personal-os/assistant_actions/mark_chore_done.js *)",
  "Bash(node personal-os/assistant_actions/add_networking_contact.js * * * * * *)",
  "Bash(node personal-os/assistant_actions/promote_job_candidate.js *)",
  "Bash(node personal-os/assistant_actions/add_job_manually.js * * * *)",
  "Bash(node personal-os/assistant_actions/remove_chore.js *)",
  "Bash(node personal-os/assistant_actions/dismiss_job_candidate.js *)",
  "Bash(node personal-os/assistant_actions/dismiss_email_tracking_item.js * *)",
  "Bash(node personal-os/assistant_actions/update_goal_status.js * *)",
  "Bash(node personal-os/assistant_actions/trigger_get_active_scan.js)",
  "Bash(node personal-os/assistant_actions/trigger_job_discovery_scan.js)",
  "Bash(node personal-os/assistant_actions/trigger_email_triage_scan.js)",
  "Bash(node personal-os/assistant_actions/trigger_morning_brief_compile.js)",
  "Bash(node personal-os/assistant_actions/replay_morning_brief.js)",
].join(",");

// Tool access for the one-click Apply flow (job-search/README.md's
// "Application-filling runbook", steps 2-6). Narrower than the Assistant
// chat's tool set: only the three runbook CLIs (no arbitrary Bash), no Edit
// (docs are generated only through generate_resume.js/generate_cover_letter.js),
// plus WebFetch (open/read the posting) and WebSearch (the one best-effort
// recruiter-sourcing lookup in step 2 of the prompt below) and Write (scoped
// by the prompt itself to job-search/fixtures/apply-<id>-*.json — the plan/
// letter files generate_resume.js/generate_cover_letter.js require as input;
// there's no narrower path-scoped Write permission available in this CLI).
// Playwright tools are scoped to exactly what's needed to open a URL, read
// the page, and fill a form — no browser_evaluate/browser_run_code_unsafe
// (arbitrary JS execution) and no browser_close (the flow must leave the
// window open for Aiden to review and submit himself).
const APPLY_ALLOWED_TOOLS = [
  "Read",
  "Write",
  "WebFetch",
  "WebSearch",
  "Bash(node job-search/lookup_contacts.js *)",
  "Bash(node job-search/generate_resume.js *)",
  "Bash(node job-search/generate_cover_letter.js *)",
  "mcp__plugin_playwright_playwright__browser_navigate",
  "mcp__plugin_playwright_playwright__browser_snapshot",
  "mcp__plugin_playwright_playwright__browser_find",
  "mcp__plugin_playwright_playwright__browser_click",
  "mcp__plugin_playwright_playwright__browser_type",
  "mcp__plugin_playwright_playwright__browser_fill_form",
  "mcp__plugin_playwright_playwright__browser_file_upload",
  "mcp__plugin_playwright_playwright__browser_select_option",
  "mcp__plugin_playwright_playwright__browser_wait_for",
  "mcp__plugin_playwright_playwright__browser_handle_dialog",
].join(",");

const MIME_TYPES = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "application/javascript",
  ".json": "application/json",
};

function serveStatic(req, res) {
  let urlPath = req.url.split("?")[0];
  if (urlPath === "/") urlPath = "/index.html";
  const resolved = path.normalize(path.join(PUBLIC_DIR, urlPath));
  if (resolved !== PUBLIC_DIR && !resolved.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  fs.readFile(resolved, (err, content) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not found");
      return;
    }
    const ext = path.extname(resolved);
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
    res.end(content);
  });
}

function todayStr() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(body);
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", () => {
      if (!body) return resolve({});
      try { resolve(JSON.parse(body)); }
      catch (err) { reject(err); }
    });
    req.on("error", reject);
  });
}

// Shells out to a job-search CLI script with a fixed, server-assembled
// argument array — never a shell string, never user input concatenated into
// a command. Any untrusted piece (e.g. a candidate id) must be validated by
// the caller *before* it's placed in `args`.
function runNodeCli(scriptPath, args) {
  return new Promise((resolve, reject) => {
    execFile("node", [scriptPath, ...args], { timeout: 15000, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) return reject(new Error((stderr || err.message).trim()));
      resolve(stdout.trim());
    });
  });
}

function runAssistantTurn(text) {
  return new Promise((resolve, reject) => {
    const systemPrompt = fs.readFileSync(ASSISTANT_SYSTEM_PROMPT_PATH, "utf8");
    const fullPrompt = `${systemPrompt}\n\nAiden's message: ${text}`;
    execFile(
      "claude",
      ["-p", fullPrompt, "--allow-dangerously-skip-permissions", "--allowedTools", ASSISTANT_ALLOWED_TOOLS, "--model", "sonnet"],
      { cwd: path.join(__dirname, ".."), timeout: 60000, maxBuffer: 10 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) return reject(new Error(stderr || err.message));
        resolve(stdout.trim());
      },
    );
  });
}

// Runbook steps 2-6 from job-search/README.md's "Application-filling
// runbook", fixed to one specific already-chosen candidate (step 1, "pick
// the next job", is skipped — the candidate id came from the dashboard
// click). Scoping decision: this drives a REAL, VISIBLE Playwright browser
// window on Aiden's machine and stops before the platform's Submit button —
// it does not submit anything itself, and it is not a detached/resumable
// flow. Aiden reviews the live window and clicks Submit himself.
function buildApplyPrompt(candidate) {
  return `You are running the one-click Apply flow for Aiden's job-search pipeline at
C:\\Users\\Aiden, for this specific, already-chosen candidate:

Company: ${candidate.company}
Role: ${candidate.role}
Posting URL: ${candidate.url}
Category: ${candidate.category}
Candidate id: ${candidate.id}

Follow job-search/README.md's "Application-filling runbook", steps 2 through 6 (step 1,
"pick the next job," is already done — this candidate is it):

2. Check for a warm contact: run
   node job-search/lookup_contacts.js "${candidate.company}"
   Separately, do ONE best-effort WebSearch attempt to identify a likely recruiter or
   talent-acquisition contact for this specific company/role (e.g. searches like
   "${candidate.company} recruiter" or "${candidate.company} talent acquisition
   ${candidate.category}" or LinkedIn-style search patterns). This is distinct from
   lookup_contacts.js, which only checks Aiden's own known contacts — this is a fresh
   external search. Surface anything credible as a suggestion. This is explicitly
   best-effort: if nothing credible turns up, say so plainly and move on. Never invent,
   guess, or infer a name, title, or contact detail that you did not actually find.
3. Open ${candidate.url} in a visible Playwright browser session
   (mcp__plugin_playwright_playwright__browser_navigate). If the posting is closed,
   removed, or otherwise gone, stop here, report that back, and do not proceed to fill
   anything.
4. Read the job description from the live page, select relevant fact IDs from
   job-search/fact_bank.json, and generate the tailored documents:
   - Write a plan JSON ONLY to job-search/fixtures/apply-${candidate.id}-plan.json (shape
     documented in job-search/README.md's "Generating a tailored resume" section), then run:
     node job-search/generate_resume.js job-search/fixtures/apply-${candidate.id}-plan.json "job-search/resumes/${candidate.company} - ${candidate.role}.docx"
   - Write a letter JSON ONLY to job-search/fixtures/apply-${candidate.id}-letter.json (shape
     documented in job-search/fixtures/sample_cover_letter.json), then run:
     node job-search/generate_cover_letter.js job-search/fixtures/apply-${candidate.id}-letter.json "job-search/cover_letters/${candidate.company} - ${candidate.role}.docx"
   Do not write any file outside those two paths. Every claim must trace back to real
   fact_bank.json content — never invent a fact, credential, or accomplishment.
5. Fill the application form fields using the Playwright browser tools: contact/education/
   work-history from job-search/fact_bank.json, resume/cover-letter upload from the files
   generated in step 4, free-text questions drafted from fact bank content only.
   - Login/CAPTCHA/2FA wall: stop, leave the browser open, and report it back for Aiden to
     complete manually.
   - Account-creation required before applying: stop and report it back — don't decide this
     for Aiden.
6. STOP BEFORE the platform's final Submit button. Do not click Submit under any
   circumstances, no matter how confident you are. Leave the browser window open and
   visible, showing the fully filled form, for Aiden to review. Aiden will click Submit
   himself in that live window, then confirm back in the dashboard — this flow never
   submits anything on its own.

End your final response with a short human-readable summary (warm-contact result,
recruiter-search suggestion or "none found," what you filled, anything that needed Aiden's
attention), followed by exactly one fenced json code block with this shape (use null for
anything you did not actually produce — never fabricate a path or value):

\`\`\`json
{"resumeFile": "job-search/resumes/....docx", "coverLetterFile": "job-search/cover_letters/....docx", "warmContact": null, "recruiterSuggestion": null}
\`\`\`

Never submit the application yourself. Never fabricate a fact, contact name, or credential.`;
}

// Pulls the trailing \`\`\`json {...} \`\`\` block a well-behaved apply-flow
// response ends with (per the prompt above) so the dashboard can carry the
// generated file paths forward into the mark-applied call without asking
// Aiden to retype them. Falls back to nulls if the model didn't include one
// or it doesn't parse — the human-readable summary is still returned either
// way, so a malformed trailer degrades gracefully rather than failing loud.
function parseApplyFlowOutput(stdout) {
  const match = stdout.match(/```json\s*([\s\S]*?)\s*```/);
  let parsed = {};
  if (match) {
    try { parsed = JSON.parse(match[1]); } catch (err) { parsed = {}; }
  }
  return {
    summary: match ? stdout.slice(0, match.index).trim() : stdout,
    resumeFile: typeof parsed.resumeFile === "string" ? parsed.resumeFile : null,
    coverLetterFile: typeof parsed.coverLetterFile === "string" ? parsed.coverLetterFile : null,
    warmContact: parsed.warmContact ?? null,
    recruiterSuggestion: parsed.recruiterSuggestion ?? null,
  };
}

function runApplyFlow(candidate) {
  return new Promise((resolve, reject) => {
    const prompt = buildApplyPrompt(candidate);
    execFile(
      "claude",
      ["-p", prompt, "--allow-dangerously-skip-permissions", "--allowedTools", APPLY_ALLOWED_TOOLS, "--model", "sonnet"],
      // Browser automation + doc generation genuinely takes longer than a chat
      // turn — 5 minutes, well short of Node's default HTTP timeout territory
      // but enough headroom for a real multi-step form fill.
      { cwd: path.join(__dirname, ".."), timeout: 300000, maxBuffer: 10 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) return reject(new Error(stderr || err.message));
        resolve(parseApplyFlowOutput(stdout.trim()));
      },
    );
  });
}

function createServer(config = {}) {
  const goalsPath = config.goalsPath || DEFAULT_GOALS_PATH;
  const projectsPath = config.projectsPath || DEFAULT_PROJECTS_PATH;
  const jobSearchTrackerPath = config.jobSearchTrackerPath || DEFAULT_JOB_SEARCH_TRACKER_PATH;
  const jobDiscoveryCandidatesPath = config.jobDiscoveryCandidatesPath || DEFAULT_JOB_DISCOVERY_CANDIDATES_PATH;
  const eventsPath = config.eventsPath || DEFAULT_EVENTS_PATH;
  const choresPath = config.choresPath || DEFAULT_CHORES_PATH;
  const emailTriagePath = config.emailTriagePath || DEFAULT_EMAIL_TRIAGE_PATH;
  const morningBriefPath = config.morningBriefPath || DEFAULT_MORNING_BRIEF_PATH;
  const weeklyRetroPath = config.weeklyRetroPath || DEFAULT_WEEKLY_RETRO_PATH;
  const taskWatchdogPath = config.taskWatchdogPath || DEFAULT_TASK_WATCHDOG_PATH;
  const assistantChatPath = config.assistantChatPath || DEFAULT_ASSISTANT_CHAT_PATH;
  const networkingCsvPath = config.networkingCsvPath || DEFAULT_NETWORKING_CSV_PATH;
  const networkingRemindersPath = config.networkingRemindersPath || DEFAULT_NETWORKING_REMINDERS_PATH;
  // Overridable so tests can stub out the real `claude -p` spawn (a live
  // browser-driving agent call) instead of actually invoking it.
  const applyFlowRunner = config.runApplyFlow || runApplyFlow;

  function buildNetworkingPayload() {
    const log = readNetworkingLog(networkingCsvPath);
    if (!log.available) {
      return { available: false, contacts: [] };
    }
    const reminders = readNetworkingReminders(networkingRemindersPath);
    const today = todayStr();
    const contacts = log.contacts.map(row => {
      const id = networkingRowId(row);
      const stageAnnotations = {};
      for (const stage of NETWORKING_STAGES) {
        const annotation = getStageAnnotation(reminders, id, stage);
        if (annotation) stageAnnotations[stage] = annotation;
      }
      return { ...row, id, stages: computeReminderStatus(row, id, reminders, today), stageAnnotations };
    });
    return { available: true, contacts };
  }

  // Cross-tile correlation: does a company Job Discovery just found a "new"
  // posting at also appear in the Networking contact list? Both sources are
  // already read elsewhere (readJobDiscoveryCandidates / readNetworkingLog) --
  // this just feeds their already-loaded arrays into the pure matcher.
  // Unavailable if either source is unavailable, since a correlation can't be
  // trusted without both sides of it.
  function buildCorrelations() {
    const discovery = readJobDiscoveryCandidates(jobDiscoveryCandidatesPath);
    const networking = readNetworkingLog(networkingCsvPath);
    if (!discovery.available || !networking.available) {
      return { available: false, matches: [] };
    }
    return { available: true, matches: findCorrelations(discovery.candidates, networking.contacts) };
  }

  function buildSummary() {
    const jobSearch = readJobSearchSummary(jobSearchTrackerPath);
    const goals = readGoals(goalsPath);
    const projects = readProjects(projectsPath);
    const today = todayStr();
    const todayItems = goals.dailyHistory[today] || [];
    return {
      jobSearch: { available: jobSearch.available, totalActive: jobSearch.totalActive, byStatus: jobSearch.byStatus },
      jobDiscovery: (() => {
        const discovery = readJobDiscoveryCandidates(jobDiscoveryCandidatesPath);
        return { available: discovery.available, newCount: discovery.newCount };
      })(),
      goals: {
        activeCount: goals.longTerm.filter(g => g.status === "active").length,
        todayDone: todayItems.filter(i => i.done).length,
        todayTotal: todayItems.length,
      },
      projects: {
        activeCount: projects.projects.filter(p => p.status === "active").length,
        titles: projects.projects.filter(p => p.status === "active").map(p => p.title),
      },
      events: (() => {
        const events = readEvents(eventsPath);
        return { available: events.available, count: events.events.length, weekOf: events.weekOf };
      })(),
      chores: (() => {
        const decorated = withDueStatus(readChores(choresPath), todayStr());
        return {
          overdueCount: decorated.chores.filter(c => c.dueStatus === "overdue").length,
          totalActive: decorated.chores.length,
        };
      })(),
      emailTriage: (() => {
        const triage = readEmailTriage(emailTriagePath);
        return {
          available: triage.available,
          needsAttentionCount: triage.available ? computeNeedsAttention(triage, todayStr()) : 0,
          headline: triage.summary.headline,
        };
      })(),
      morningBrief: (() => {
        const brief = readMorningBrief(morningBriefPath);
        return { available: brief.available, ready: brief.available && brief.dateFor === todayStr() };
      })(),
      networking: (() => {
        const payload = buildNetworkingPayload();
        if (!payload.available) return { available: false, dueCount: 0 };
        const dueCount = payload.contacts.filter(c => NETWORKING_STAGES.some(stage => c.stages[stage] === "due")).length;
        return { available: true, dueCount };
      })(),
    };
  }

  async function handleApi(req, res, urlPath) {
    if (req.method === "GET" && urlPath === "/api/summary") {
      return sendJson(res, 200, buildSummary());
    }
    if (req.method === "GET" && urlPath === "/api/goals") {
      return sendJson(res, 200, readGoals(goalsPath));
    }
    if (req.method === "GET" && urlPath === "/api/projects") {
      return sendJson(res, 200, readProjects(projectsPath));
    }
    if (req.method === "GET" && urlPath === "/api/job-search") {
      return sendJson(res, 200, readJobSearchSummary(jobSearchTrackerPath));
    }
    if (req.method === "GET" && urlPath === "/api/job-discovery") {
      return sendJson(res, 200, readJobDiscoveryCandidates(jobDiscoveryCandidatesPath));
    }
    const jobDiscoveryPromoteMatch = urlPath.match(/^\/api\/job-discovery\/([^/]+)\/promote$/);
    if (req.method === "POST" && jobDiscoveryPromoteMatch) {
      const id = jobDiscoveryPromoteMatch[1];
      if (!CANDIDATE_ID_RE.test(id)) {
        return sendJson(res, 400, { error: "invalid candidate id" });
      }
      try {
        await runNodeCli(PROMOTE_CANDIDATE_CLI, [
          id, "--candidates-file", jobDiscoveryCandidatesPath, "--tracker-file", jobSearchTrackerPath,
        ]);
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
      return sendJson(res, 200, readJobDiscoveryCandidates(jobDiscoveryCandidatesPath));
    }
    const jobDiscoveryDismissMatch = urlPath.match(/^\/api\/job-discovery\/([^/]+)\/dismiss$/);
    if (req.method === "POST" && jobDiscoveryDismissMatch) {
      const id = jobDiscoveryDismissMatch[1];
      if (!CANDIDATE_ID_RE.test(id)) {
        return sendJson(res, 400, { error: "invalid candidate id" });
      }
      try {
        await runNodeCli(DISMISS_CANDIDATE_CLI, [id, "--candidates-file", jobDiscoveryCandidatesPath]);
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
      return sendJson(res, 200, readJobDiscoveryCandidates(jobDiscoveryCandidatesPath));
    }
    const jobDiscoveryApplyMatch = urlPath.match(/^\/api\/job-discovery\/([^/]+)\/apply$/);
    if (req.method === "POST" && jobDiscoveryApplyMatch) {
      const id = jobDiscoveryApplyMatch[1];
      if (!CANDIDATE_ID_RE.test(id)) {
        return sendJson(res, 400, { error: "invalid candidate id" });
      }
      // Look up by raw (uncapped) candidates.json, not the display-capped
      // reader — a candidate id from the dashboard must always resolve here
      // even if it happens to sit past the 50-item display cap.
      if (!readRawCandidates) {
        return sendJson(res, 503, { error: "job-search repo not available" });
      }
      const rawCandidates = readRawCandidates(jobDiscoveryCandidatesPath);
      const candidate = rawCandidates.candidates.find(c => c.id === id);
      if (!candidate) {
        return sendJson(res, 404, { error: "candidate not found" });
      }
      try {
        const result = await applyFlowRunner(candidate);
        return sendJson(res, 200, result);
      } catch (err) {
        return sendJson(res, 502, { error: err.message });
      }
    }
    const jobDiscoveryMarkAppliedMatch = urlPath.match(/^\/api\/job-discovery\/([^/]+)\/mark-applied$/);
    if (req.method === "POST" && jobDiscoveryMarkAppliedMatch) {
      const id = jobDiscoveryMarkAppliedMatch[1];
      if (!CANDIDATE_ID_RE.test(id)) {
        return sendJson(res, 400, { error: "invalid candidate id" });
      }
      const body = await readRequestBody(req);
      const resumeFile = typeof body.resumeFile === "string" ? body.resumeFile : "";
      const coverLetterFile = typeof body.coverLetterFile === "string" ? body.coverLetterFile : "";
      if ((resumeFile && isFlagLike(resumeFile)) || (coverLetterFile && isFlagLike(coverLetterFile))) {
        return sendJson(res, 400, { error: 'file paths must not start with "-"' });
      }
      try {
        const args = [
          id, "--date-applied", todayStr(),
          "--candidates-file", jobDiscoveryCandidatesPath, "--tracker-file", jobSearchTrackerPath,
        ];
        if (resumeFile) args.push("--resume-file", resumeFile);
        if (coverLetterFile) args.push("--cover-letter-file", coverLetterFile);
        await runNodeCli(MARK_APPLIED_CANDIDATE_CLI, args);
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
      return sendJson(res, 200, readJobDiscoveryCandidates(jobDiscoveryCandidatesPath));
    }
    if (req.method === "POST" && urlPath === "/api/job-search/status") {
      const body = await readRequestBody(req);
      if (typeof body.url !== "string" || !body.url) {
        return sendJson(res, 400, { error: "url is required" });
      }
      if (isFlagLike(body.url)) {
        return sendJson(res, 400, { error: "url must not start with \"-\"" });
      }
      if (!VALID_TRACKER_STATUSES.includes(body.status)) {
        return sendJson(res, 400, { error: `invalid status: ${body.status}` });
      }
      try {
        await runNodeCli(UPDATE_TRACKER_CLI, [body.url, `status=${body.status}`, "--tracker", jobSearchTrackerPath]);
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
      return sendJson(res, 200, readJobSearchSummary(jobSearchTrackerPath));
    }
    if (req.method === "GET" && urlPath === "/api/correlations") {
      return sendJson(res, 200, buildCorrelations());
    }
    if (req.method === "GET" && urlPath === "/api/networking") {
      return sendJson(res, 200, buildNetworkingPayload());
    }
    if (req.method === "POST" && urlPath === "/api/networking") {
      const body = await readRequestBody(req);
      const contact_name = typeof body.contact_name === "string" ? body.contact_name.trim() : "";
      const company = typeof body.company === "string" ? body.company.trim() : "";
      const channel = typeof body.channel === "string" ? body.channel.trim() : "";
      const summary = typeof body.summary === "string" ? body.summary.trim() : "";
      const introduced_by = typeof body.introduced_by === "string" ? body.introduced_by.trim() : "";
      if (!contact_name || !company || !channel || !summary) {
        return sendJson(res, 400, { error: "contact_name, company, channel, and summary are required" });
      }
      if ([contact_name, company, channel, summary, introduced_by].some(isFlagLike)) {
        return sendJson(res, 400, { error: "fields must not start with \"-\"" });
      }
      try {
        await runNodeCli(ADD_NETWORKING_ENTRY_CLI, [
          contact_name, company, "", channel, summary, introduced_by, "--file", networkingCsvPath,
        ]);
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
      return sendJson(res, 200, buildNetworkingPayload());
    }
    const networkingStatusMatch = urlPath.match(/^\/api\/networking\/([^/]+)\/([^/]+)\/status$/);
    if (req.method === "POST" && networkingStatusMatch) {
      const id = decodeURIComponent(networkingStatusMatch[1]);
      const stage = networkingStatusMatch[2];
      const body = await readRequestBody(req);
      if (!NETWORKING_STAGES.includes(stage)) {
        return sendJson(res, 400, { error: `invalid reminder stage: ${stage}` });
      }
      try {
        const existing = readNetworkingReminders(networkingRemindersPath);
        const updated = setStageStatus(existing, id, stage, body.status);
        writeNetworkingReminders(networkingRemindersPath, updated);
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
      return sendJson(res, 200, buildNetworkingPayload());
    }
    if (req.method === "GET" && urlPath === "/api/events") {
      return sendJson(res, 200, readEvents(eventsPath));
    }
    if (req.method === "GET" && urlPath === "/api/chores") {
      return sendJson(res, 200, withDueStatus(readChores(choresPath), todayStr()));
    }
    if (req.method === "POST" && urlPath === "/api/chores") {
      const body = await readRequestBody(req);
      let data = readChores(choresPath);
      data = addChore(data, { name: body.name, intervalDays: body.intervalDays });
      writeChores(choresPath, data);
      return sendJson(res, 200, withDueStatus(data, todayStr()));
    }
    const choreDoneMatch = urlPath.match(/^\/api\/chores\/([^/]+)\/done$/);
    if (req.method === "POST" && choreDoneMatch) {
      let data = readChores(choresPath);
      data = markChoreDone(data, choreDoneMatch[1]);
      writeChores(choresPath, data);
      return sendJson(res, 200, withDueStatus(data, todayStr()));
    }
    const choreDeleteMatch = urlPath.match(/^\/api\/chores\/([^/]+)$/);
    if (req.method === "DELETE" && choreDeleteMatch) {
      let data = readChores(choresPath);
      data = removeChore(data, choreDeleteMatch[1]);
      writeChores(choresPath, data);
      return sendJson(res, 200, withDueStatus(data, todayStr()));
    }
    if (req.method === "GET" && urlPath === "/api/email-triage") {
      return sendJson(res, 200, readEmailTriage(emailTriagePath));
    }
    const sentStatusMatch = urlPath.match(/^\/api\/email-triage\/sent\/([^/]+)\/status$/);
    if (req.method === "POST" && sentStatusMatch) {
      const body = await readRequestBody(req);
      const { available, ...existing } = readEmailTriage(emailTriagePath);
      const data = markSentTrackingStatus(existing, sentStatusMatch[1], body.status);
      writeEmailTriage(emailTriagePath, data);
      return sendJson(res, 200, data);
    }
    const inboundStatusMatch = urlPath.match(/^\/api\/email-triage\/inbound\/([^/]+)\/status$/);
    if (req.method === "POST" && inboundStatusMatch) {
      const body = await readRequestBody(req);
      const { available, ...existing } = readEmailTriage(emailTriagePath);
      const data = markInboundTrackingStatus(existing, inboundStatusMatch[1], body.status);
      writeEmailTriage(emailTriagePath, data);
      return sendJson(res, 200, data);
    }
    if (req.method === "GET" && urlPath === "/api/task-watchdog") {
      const state = readWatchdogState(taskWatchdogPath);
      const tasks = TASK_REGISTRY.map(t => ({
        name: t.name,
        label: t.label,
        ...(state.tasks[t.name] || { status: "unknown", attempts: 0, lastKnownGoodAt: null }),
      }));
      return sendJson(res, 200, { available: state.available, lastRunAt: state.lastRunAt || null, tasks });
    }
    if (req.method === "GET" && urlPath === "/api/morning-brief") {
      return sendJson(res, 200, readMorningBrief(morningBriefPath));
    }
    if (req.method === "GET" && urlPath === "/api/weekly-retro") {
      return sendJson(res, 200, readWeeklyRetro(weeklyRetroPath));
    }
    if (req.method === "POST" && urlPath === "/api/morning-brief/play") {
      const brief = readMorningBrief(morningBriefPath);
      if (!brief.available || brief.dateFor !== todayStr()) {
        return sendJson(res, 404, { error: "not ready yet" });
      }
      const apiKey = process.env.ELEVENLABS_API_KEY;
      if (!apiKey) {
        return sendJson(res, 200, { audioAvailable: false, script: brief.script, reason: "ELEVENLABS_API_KEY not set" });
      }
      try {
        const audioBuffer = await synthesizeSpeech(brief.script, { apiKey, voiceId: process.env.ELEVENLABS_VOICE_ID });
        res.writeHead(200, { "Content-Type": "audio/mpeg", "Content-Length": audioBuffer.length });
        res.end(audioBuffer);
        return;
      } catch (err) {
        return sendJson(res, 200, { audioAvailable: false, script: brief.script, reason: err.message });
      }
    }
    if (req.method === "GET" && urlPath === "/api/assistant/history") {
      return sendJson(res, 200, readAssistantChat(assistantChatPath));
    }
    if (req.method === "POST" && urlPath === "/api/assistant/message") {
      const body = await readRequestBody(req);
      const { available, ...existing } = readAssistantChat(assistantChatPath);
      let data = appendMessage(existing, { role: "user", content: body.text, timestamp: new Date().toISOString() });
      writeAssistantChat(assistantChatPath, data);
      try {
        const reply = await runAssistantTurn(body.text);
        data = appendMessage(data, { role: "assistant", content: reply, timestamp: new Date().toISOString() });
        writeAssistantChat(assistantChatPath, data);
        return sendJson(res, 200, { reply });
      } catch (err) {
        data = appendMessage(data, { role: "assistant", content: `Error: ${err.message}`, timestamp: new Date().toISOString() });
        writeAssistantChat(assistantChatPath, data);
        return sendJson(res, 200, { reply: `Error: ${err.message}` });
      }
    }
    if (req.method === "POST" && urlPath === "/api/goals/long-term") {
      const body = await readRequestBody(req);
      let data = readGoals(goalsPath);
      data = addLongTermGoal(data, { title: body.title, notes: body.notes });
      writeGoals(goalsPath, data);
      return sendJson(res, 200, data);
    }
    const statusMatch = urlPath.match(/^\/api\/goals\/long-term\/([^/]+)\/status$/);
    if (req.method === "POST" && statusMatch) {
      const body = await readRequestBody(req);
      let data = readGoals(goalsPath);
      data = updateLongTermGoalStatus(data, statusMatch[1], body.status);
      writeGoals(goalsPath, data);
      return sendJson(res, 200, data);
    }
    if (req.method === "POST" && urlPath === "/api/goals/daily/item") {
      const body = await readRequestBody(req);
      let data = readGoals(goalsPath);
      data = addChecklistItem(data, todayStr(), body.text);
      writeGoals(goalsPath, data);
      return sendJson(res, 200, data);
    }
    const toggleMatch = urlPath.match(/^\/api\/goals\/daily\/item\/(\d+)\/toggle$/);
    if (req.method === "POST" && toggleMatch) {
      let data = readGoals(goalsPath);
      data = toggleChecklistItem(data, todayStr(), Number(toggleMatch[1]));
      writeGoals(goalsPath, data);
      return sendJson(res, 200, data);
    }
    if (req.method === "POST" && urlPath === "/api/projects") {
      const body = await readRequestBody(req);
      let data = readProjects(projectsPath);
      data = addProject(data, { title: body.title, notes: body.notes });
      writeProjects(projectsPath, data);
      return sendJson(res, 200, data);
    }
    const projStatusMatch = urlPath.match(/^\/api\/projects\/([^/]+)\/status$/);
    if (req.method === "POST" && projStatusMatch) {
      const body = await readRequestBody(req);
      let data = readProjects(projectsPath);
      data = updateProjectStatus(data, projStatusMatch[1], body.status);
      writeProjects(projectsPath, data);
      return sendJson(res, 200, data);
    }
    sendJson(res, 404, { error: "not found" });
  }

  return http.createServer((req, res) => {
    const urlPath = req.url.split("?")[0];
    if (urlPath.startsWith("/api/")) {
      handleApi(req, res, urlPath).catch(err => {
        sendJson(res, 400, { error: err.message });
      });
      return;
    }
    serveStatic(req, res);
  });
}

module.exports = { createServer, PORT };

if (require.main === module) {
  createServer().listen(PORT, "127.0.0.1", () => {
    console.log(`Personal OS running at http://127.0.0.1:${PORT}`);
  });
}
