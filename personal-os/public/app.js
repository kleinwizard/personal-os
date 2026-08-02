const REFRESH_INTERVAL_MS = 30000;
const JOB_SEARCH_PREVIEW_COUNT = 5;
const EVENTS_PREVIEW_COUNT = 5;
const JOB_DISCOVERY_PREVIEW_COUNT = 5;
const NETWORKING_STAGES = ["thankYou", "twoWeek", "oneMonth", "sixMonth"];
const NETWORKING_STAGE_LABELS = {
  thankYou: "Thank-you note",
  twoWeek: "2-week check-in",
  oneMonth: "1-month check-in",
  sixMonth: "6-month check-in",
};

let morningBriefBusy = false;
let assistantSending = false;

function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function setHtmlIfNotFocused(id, html, force = false) {
  const el = document.getElementById(id);
  if (!el) return;
  // Don't clobber an in-progress edit elsewhere in the tile — except when this
  // refresh was triggered by the user's own action (force=true), since in that
  // case the focused element is typically the very input/button/select that
  // just fired the action, and skipping the render here would silently hide
  // the result of what the user just did.
  if (!force && el.contains(document.activeElement)) return;
  el.innerHTML = html;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function safeHref(url) {
  return /^https?:\/\//i.test(url) ? url : "#";
}

function formatCategory(category) {
  return String(category)
    .split("_")
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function todayStr() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

async function fetchJson(url) {
  const res = await fetch(url);
  return res.json();
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json();
}

// ---------------------------------------------------------------------------
// Headline (tile-value/tile-sub) rendering — sourced from /api/summary
// ---------------------------------------------------------------------------

function renderHeadlines(data) {
  if (data.jobSearch.available) {
    setText("tile-job-search-value", String(data.jobSearch.totalActive));
    setText("tile-job-search-sub", "active applications");
  } else {
    setText("tile-job-search-value", "N/A");
    setText("tile-job-search-sub", "job-search data unavailable");
  }

  setText("tile-goals-value", String(data.goals.activeCount));
  setText("tile-goals-sub", `today ${data.goals.todayDone}/${data.goals.todayTotal}`);

  setText("tile-projects-value", String(data.projects.activeCount));
  setText("tile-projects-sub", data.projects.titles.join(", ") || "no active projects");

  if (data.events.available) {
    setText("tile-get-active-value", String(data.events.count));
    setText("tile-get-active-sub", data.events.weekOf ? `week of ${data.events.weekOf}` : "");
  } else {
    setText("tile-get-active-value", "—");
    setText("tile-get-active-sub", "no scan yet");
  }

  if (!data.jobDiscovery.available) {
    setText("tile-job-discovery-value", "—");
    setText("tile-job-discovery-sub", "no scan yet");
  } else if (data.jobDiscovery.newCount === 0) {
    setText("tile-job-discovery-value", "ALL CLEAR");
    setText("tile-job-discovery-sub", "no new candidates");
  } else {
    setText("tile-job-discovery-value", String(data.jobDiscovery.newCount));
    setText("tile-job-discovery-sub", "new candidates");
  }

  if (!data.networking.available) {
    setText("tile-networking-value", "—");
    setText("tile-networking-sub", "no log yet");
  } else if (data.networking.dueCount === 0) {
    setText("tile-networking-value", "ALL CAUGHT UP");
    setText("tile-networking-sub", "no reminders due");
  } else {
    setText("tile-networking-value", String(data.networking.dueCount));
    setText("tile-networking-sub", "reminders due");
  }

  if (data.chores.totalActive === 0) {
    setText("tile-household-value", "—");
    setText("tile-household-sub", "no chores tracked");
  } else if (data.chores.overdueCount === 0) {
    setText("tile-household-value", "ALL CLEAR");
    setText("tile-household-sub", `${data.chores.totalActive} TRACKED`);
  } else {
    setText("tile-household-value", `${data.chores.overdueCount} OVERDUE`);
    setText("tile-household-sub", `${data.chores.totalActive} TRACKED`);
  }

  if (!data.emailTriage.available) {
    setText("tile-email-triage-value", "—");
    setText("tile-email-triage-sub", "no scan yet");
  } else if (data.emailTriage.needsAttentionCount === 0) {
    setText("tile-email-triage-value", "ALL CLEAR");
    setText("tile-email-triage-sub", data.emailTriage.headline || "");
  } else {
    setText("tile-email-triage-value", `${data.emailTriage.needsAttentionCount} NEED ATTENTION`);
    setText("tile-email-triage-sub", data.emailTriage.headline || "");
  }
}

// ---------------------------------------------------------------------------
// Tile body rendering — full inline content, sourced from each entity's own
// endpoint. A "see more" toggle expands a hidden block inline (same tile,
// same page) for genuinely deep/rarely-needed detail; it never replaces the
// page with a separate panel.
// ---------------------------------------------------------------------------

function seeMoreToggle(id, label, restHtml) {
  return `<button type="button" class="see-more-toggle" data-target="${id}" data-more-label="${escapeHtml(label)}" data-less-label="Show fewer">${escapeHtml(label)}</button>
    <div class="tile-more hidden" id="${id}">${restHtml}</div>`;
}

// Shared button classes — filled warm gradient for primary/affirmative
// actions, quiet outline for destructive ones, so the two are
// distinguishable at a glance and not just by label text.
const BTN_PRIMARY = "btn btn-primary";
const BTN_DANGER = "btn btn-ghost-danger";

const JOB_SEARCH_STATUSES = [
  "to_apply", "tailoring", "ready_for_review", "submitted", "closed",
  "rejected", "interview", "offer", "needs_review",
];

function jobSearchStatusSelect(row) {
  const options = JOB_SEARCH_STATUSES
    .map(s => `<option value="${s}" ${row.status === s ? "selected" : ""}>${s}</option>`)
    .join("");
  return `<select data-job-search-url="${escapeHtml(row.url)}" class="job-search-status-select">${options}</select>`;
}

function renderJobSearchBody(data) {
  if (!data.available) {
    return `<p class="tile-empty">job-search data unavailable</p>`;
  }
  const statusLine = Object.entries(data.byStatus)
    .map(([status, count]) => `${escapeHtml(status)}: ${count}`)
    .join(" · ");
  const rows = data.rows || [];

  const staleRows = rows.filter(r => r.stale);
  const staleHtml = staleRows.length > 0
    ? `
      <div class="tile-subsection-label">NEEDS FOLLOW-UP</div>
      ${staleRows.map(r => `<div class="row-line">${escapeHtml(r.company)} — ${escapeHtml(r.role)} — submitted ${r.businessDaysSinceApplied} business days ago, no response</div>`).join("")}
    ` : "";

  const rowLine = r => `
    <div class="row-line">
      <span>${escapeHtml(r.company)} — ${escapeHtml(r.role)} — applied ${escapeHtml(r.date_applied || r.date_added || "—")}</span>
      ${jobSearchStatusSelect(r)}
    </div>`;
  const preview = rows.slice(0, JOB_SEARCH_PREVIEW_COUNT);
  const rest = rows.slice(JOB_SEARCH_PREVIEW_COUNT);
  const previewHtml = preview.map(rowLine).join("") || `<p class="tile-empty">No applications yet.</p>`;
  const seeMore = rest.length > 0
    ? seeMoreToggle("job-search-more", `See all ${rows.length}`, rest.map(rowLine).join(""))
    : "";
  return `${staleHtml}${statusLine ? `<p class="tile-stat-line">${statusLine}</p>` : ""}${previewHtml}${seeMore}`;
}

function renderGoalsBody(data) {
  const longTermRows = data.longTerm.map(g => `
    <div class="row-line">
      <span>[${escapeHtml(g.status)}] ${escapeHtml(g.title)} — ${escapeHtml(g.notes)}</span>
      <select data-goal-id="${g.id}" class="status-select">
        <option value="active" ${g.status === "active" ? "selected" : ""}>active</option>
        <option value="paused" ${g.status === "paused" ? "selected" : ""}>paused</option>
        <option value="done" ${g.status === "done" ? "selected" : ""}>done</option>
      </select>
    </div>`).join("") || `<p class="tile-empty">No goals yet.</p>`;

  const today = todayStr();
  const items = data.dailyHistory[today] || [];
  const itemRows = items.map((item, i) => `
    <div class="row-line">
      <label>
        <input type="checkbox" data-item-index="${i}" ${item.done ? "checked" : ""}>
        ${escapeHtml(item.text)}
      </label>
    </div>`).join("") || `<p class="tile-empty">Nothing on today's list.</p>`;

  return `
    <div class="tile-subsection-label">LONG-TERM</div>
    ${longTermRows}
    <form id="add-goal-form" class="inline-form">
      <input type="text" id="new-goal-title" placeholder="Goal title" required>
      <input type="text" id="new-goal-notes" placeholder="Notes (optional)">
      <button type="submit" class="${BTN_PRIMARY}">Add</button>
    </form>
    <div class="tile-subsection-label">TODAY</div>
    ${itemRows}
    <form id="add-item-form" class="inline-form">
      <input type="text" id="new-item-text" placeholder="Today's item" required>
      <button type="submit" class="${BTN_PRIMARY}">Add</button>
    </form>
  `;
}

function emailTriageRow(id, label, subtext, gmailLink, statusUrl) {
  return `
    <div class="row-line">
      <span>${escapeHtml(label)} — ${escapeHtml(subtext)} — <a href="${escapeHtml(safeHref(gmailLink))}" target="_blank" rel="noopener noreferrer">open</a></span>
      <span>
        <button type="button" class="${BTN_PRIMARY}" data-triage-status="${statusUrl}" data-triage-value="acknowledged">Acknowledge</button>
        <button type="button" class="${BTN_DANGER}" data-triage-status="${statusUrl}" data-triage-value="dismissed">Dismiss</button>
      </span>
    </div>`;
}

function renderEmailTriageBody(data) {
  if (!data.available) {
    return `<p class="tile-empty">No scan yet.</p>`;
  }
  const topItemsHtml = (data.summary.topItems || []).map(t => `<div class="row-line">${escapeHtml(t)}</div>`).join("") || `<p class="tile-empty">Nothing flagged right now.</p>`;

  const sentActive = data.sentTracking
    .filter(i => i.status === "awaiting_reply" || i.status === "needs_acknowledgment")
    .sort((a, b) => a.sentAt.localeCompare(b.sentAt));
  const sentHtml = sentActive
    .map(i => emailTriageRow(i.to, i.subject, i.status === "needs_acknowledgment" ? "reply received — needs ack" : `sent ${i.sentAt}`, i.gmailLink, `/api/email-triage/sent/${i.id}/status`))
    .join("") || `<p class="tile-empty">Nothing waiting on a reply.</p>`;

  const inboundActive = data.inboundTracking
    .filter(i => i.status === "awaiting_response" || i.status === "needs_acknowledgment")
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  const inboundHtml = inboundActive
    .map(i => emailTriageRow(i.from, i.subject, i.status === "needs_acknowledgment" ? "responded — needs ack" : `received ${i.receivedAt}`, i.gmailLink, `/api/email-triage/inbound/${i.id}/status`))
    .join("") || `<p class="tile-empty">Nothing needs a response.</p>`;

  return `
    <div class="tile-subsection-label">RIGHT NOW</div>
    ${topItemsHtml}
    <div class="tile-subsection-label">WAITING ON A REPLY</div>
    ${sentHtml}
    <div class="tile-subsection-label">NEEDS YOUR RESPONSE</div>
    ${inboundHtml}
  `;
}

function renderProjectsBody(data) {
  const rows = data.projects.map(p => `
    <div class="row-line">
      <span>[${escapeHtml(p.status)}] ${escapeHtml(p.title)} — ${escapeHtml(p.notes)}</span>
      <select data-project-id="${p.id}" class="project-status-select">
        <option value="active" ${p.status === "active" ? "selected" : ""}>active</option>
        <option value="paused" ${p.status === "paused" ? "selected" : ""}>paused</option>
        <option value="done" ${p.status === "done" ? "selected" : ""}>done</option>
      </select>
    </div>`).join("") || `<p class="tile-empty">No projects yet.</p>`;

  return `
    ${rows}
    <form id="add-project-form" class="inline-form">
      <input type="text" id="new-project-title" placeholder="Project title" required>
      <input type="text" id="new-project-notes" placeholder="Notes (optional)">
      <button type="submit" class="${BTN_PRIMARY}">Add</button>
    </form>
  `;
}

function renderEventsBody(data) {
  if (!data.available || data.events.length === 0) {
    return `<p class="tile-empty">No scan yet.</p>`;
  }
  const eventLine = e => `<div class="row-line">[${escapeHtml(e.category)}] ${escapeHtml(e.title)} — ${escapeHtml(e.date)} ${escapeHtml(e.time)} @ ${escapeHtml(e.location)} — <a href="${escapeHtml(safeHref(e.link))}" target="_blank" rel="noopener noreferrer">link</a><br><em>${escapeHtml(e.note)}</em></div>`;
  const preview = data.events.slice(0, EVENTS_PREVIEW_COUNT);
  const rest = data.events.slice(EVENTS_PREVIEW_COUNT);
  const previewHtml = preview.map(eventLine).join("");
  const seeMore = rest.length > 0
    ? seeMoreToggle("events-more", `See all ${data.events.length}`, rest.map(eventLine).join(""))
    : "";
  return `<p class="tile-stat-line">Week of ${escapeHtml(data.weekOf)}</p>${previewHtml}${seeMore}`;
}

// Per-candidate Apply flow state, keyed by candidate id. Purely client-side/
// in-memory (not persisted, not part of the candidates.json schema) — it
// just tracks what's happening in the browser tab across the periodic
// refreshAll() re-renders while a claude -p apply run is in flight, so a
// 30s poll tick doesn't reset an in-progress "Applying…" back to the Apply
// button. Cleared once mark-applied succeeds and the candidate leaves the
// new list for good.
const jobDiscoveryApplyState = {};

// Cross-tile correlation section: companies that are both a "new" Job
// Discovery candidate and a known Networking contact. Sourced from
// /api/correlations (lib/correlations.js's findCorrelations, applied to the
// same two datasets the Job Discovery and Networking tiles already read).
// Renders nothing when there are no matches -- an empty "no correlations"
// state would just be noise under the candidate list, not a status worth a
// permanent "all clear" line the way overdue chores or due reminders are.
function renderCorrelationsSection(correlations) {
  if (!correlations || !correlations.available || correlations.matches.length === 0) {
    return "";
  }
  const rows = correlations.matches.map(m => `
    <div class="row-line">
      <span class="row-annotation">${escapeHtml(m.message)}</span>
    </div>`).join("");
  return `<div class="tile-subsection-label">KNOWN CONTACTS AT THESE COMPANIES</div>${rows}`;
}

function renderJobDiscoveryBody(data, correlations) {
  if (!data.available) {
    return `<p class="tile-empty">No scan yet.</p>`;
  }
  const correlationsHtml = renderCorrelationsSection(correlations);
  const newCandidates = data.candidates.filter(c => c.status === "new");
  if (newCandidates.length === 0) {
    return `<p class="tile-empty">No new candidates.</p>`;
  }
  const candidateLine = c => {
    const applyState = jobDiscoveryApplyState[c.id];
    let actionsHtml;
    if (applyState && applyState.status === "running") {
      actionsHtml = `<span class="tile-empty">Applying… a visible browser window will open — this can take a few minutes.</span>`;
    } else if (applyState && applyState.status === "done") {
      actionsHtml = `
        <div class="row-line"><em>${escapeHtml(applyState.summary || "Apply flow finished — review the open browser window.")}</em></div>
        ${applyState.recruiterSuggestion ? `<div class="row-line"><em>Recruiter suggestion: ${escapeHtml(applyState.recruiterSuggestion)}</em></div>` : ""}
        <span>Review the live browser window and click Submit yourself, then:</span>
        <button type="button" class="${BTN_PRIMARY}" data-job-discovery-mark-applied="${escapeHtml(c.id)}">Mark as Applied</button>
      `;
    } else if (applyState && applyState.status === "error") {
      actionsHtml = `
        <span class="tile-empty">Apply failed: ${escapeHtml(applyState.error || "unknown error")}</span>
        <button type="button" class="${BTN_PRIMARY}" data-job-discovery-apply="${escapeHtml(c.id)}">Retry Apply</button>
      `;
    } else {
      actionsHtml = `
        <button type="button" class="${BTN_PRIMARY}" data-job-discovery-promote="${escapeHtml(c.id)}">Promote</button>
        <button type="button" class="${BTN_PRIMARY}" data-job-discovery-apply="${escapeHtml(c.id)}">Apply</button>
        <button type="button" class="${BTN_DANGER}" data-job-discovery-dismiss="${escapeHtml(c.id)}">Dismiss</button>
      `;
    }
    return `
    <div class="row-line">
      <span>[${escapeHtml(formatCategory(c.category))}] ${escapeHtml(c.company)} — ${escapeHtml(c.role)} — <a href="${escapeHtml(safeHref(c.url))}" target="_blank" rel="noopener noreferrer">link</a></span>
      <span>${actionsHtml}</span>
    </div>`;
  };
  const preview = newCandidates.slice(0, JOB_DISCOVERY_PREVIEW_COUNT);
  const rest = newCandidates.slice(JOB_DISCOVERY_PREVIEW_COUNT);
  const previewHtml = preview.map(candidateLine).join("");
  const seeMore = rest.length > 0
    ? seeMoreToggle("job-discovery-more", `See all ${newCandidates.length}`, rest.map(candidateLine).join(""))
    : "";
  return `${correlationsHtml}${previewHtml}${seeMore}`;
}

function renderNetworkingBody(data) {
  const formHtml = `
    <form id="add-networking-form" class="inline-form">
      <input type="text" id="new-networking-contact" placeholder="Contact name" required>
      <input type="text" id="new-networking-company" placeholder="Company" required>
      <input type="text" id="new-networking-channel" placeholder="Channel (e.g. coffee chat)" required>
      <input type="text" id="new-networking-summary" placeholder="What did you discuss?" required>
      <input type="text" id="new-networking-introduced-by" placeholder="Introduced by (optional)">
      <button type="submit" class="${BTN_PRIMARY}">Log conversation</button>
    </form>`;
  if (!data.available) {
    return `<p class="tile-empty">No networking log yet.</p>${formHtml}`;
  }
  const dueEntries = [];
  data.contacts.forEach(c => {
    NETWORKING_STAGES.forEach(stage => {
      if (c.stages[stage] === "due") dueEntries.push({ contact: c, stage });
    });
  });
  const reminderLine = ({ contact, stage }) => {
    const annotation = contact.stageAnnotations && contact.stageAnnotations[stage];
    const annotationHtml = annotation
      ? `<span class="row-annotation">may have changed — ${escapeHtml(annotation.note)} (checked ${escapeHtml(annotation.checkedAt)})</span>`
      : "";
    return `
    <div class="row-line">
      <span>${escapeHtml(NETWORKING_STAGE_LABELS[stage])} — ${escapeHtml(contact.contact_name)} (${escapeHtml(contact.company)}) — logged ${escapeHtml(contact.date)}${annotationHtml}</span>
      <span>
        <button type="button" class="${BTN_PRIMARY}" data-networking-id="${escapeHtml(contact.id)}" data-networking-stage="${stage}" data-networking-value="acknowledged">Acknowledge</button>
        <button type="button" class="${BTN_DANGER}" data-networking-id="${escapeHtml(contact.id)}" data-networking-stage="${stage}" data-networking-value="dismissed">Dismiss</button>
      </span>
    </div>`;
  };
  const dueHtml = dueEntries.length > 0
    ? `<div class="tile-subsection-label">DUE FOR FOLLOW-UP</div>${dueEntries.map(reminderLine).join("")}`
    : `<p class="tile-empty">No reminders due.</p>`;
  return `${dueHtml}${formHtml}`;
}

// ---------------------------------------------------------------------------
// Weekly Retro tile — sourced from /api/weekly-retro (data/weekly_retro.json,
// compiled once a week by scripts/run_weekly_retro_compile.ps1). Same
// available:false-until-first-compile degrade as Morning Brief.
// ---------------------------------------------------------------------------

function renderWeeklyRetroHeadline(data) {
  if (!data.available) {
    setText("tile-weekly-retro-value", "—");
    setText("tile-weekly-retro-sub", "not compiled yet");
    return;
  }
  setText("tile-weekly-retro-value", `Week of ${data.weekOf}`);
  setText("tile-weekly-retro-sub", `${data.applications.submittedThisWeek} submitted · ${data.jobDiscovery.total} new roles`);
}

function renderWeeklyRetroBody(data) {
  if (!data.available) {
    return `<p class="tile-empty">No weekly retro compiled yet.</p>`;
  }
  const app = data.applications;
  const byStatusLine = Object.entries(app.byStatus || {})
    .map(([status, count]) => `${escapeHtml(status)}: ${count}`)
    .join(" · ");
  const brokenHtml = data.chores.broken.length > 0
    ? data.chores.broken.map(c => `<div class="row-line">${escapeHtml(c.name)} — streak broke ${escapeHtml(c.date)}</div>`).join("")
    : `<p class="tile-empty">No streaks broke this week.</p>`;
  const categoryLine = Object.entries(data.jobDiscovery.byCategory || {})
    .map(([cat, count]) => `${escapeHtml(formatCategory(cat))}: ${count}`)
    .join(" · ");

  return `
    <p class="tile-stat-line">${escapeHtml(data.summary)}</p>
    <div class="tile-subsection-label">APPLICATIONS</div>
    <div class="row-line"><span>${app.submittedThisWeek} submitted, ${app.responsesThisWeek} responses this week</span></div>
    ${byStatusLine ? `<p class="tile-stat-line">${byStatusLine}</p>` : ""}
    <div class="tile-subsection-label">CHORES</div>
    ${brokenHtml}
    <div class="tile-subsection-label">NETWORKING</div>
    <div class="row-line"><span>${data.networking.cameDue} reminder(s) came due, ${data.networking.actedOn} acted on</span></div>
    <div class="tile-subsection-label">JOB DISCOVERY</div>
    <div class="row-line"><span>${data.jobDiscovery.total} new candidate(s)${categoryLine ? ` — ${categoryLine}` : ""}</span></div>
  `;
}

function renderHouseholdBody(data) {
  const formHtml = `
    <form id="add-chore-form" class="inline-form">
      <input type="text" id="new-chore-name" placeholder="Chore name" required>
      <input type="number" id="new-chore-interval" placeholder="Interval (days)" min="1" required>
      <button type="submit" class="${BTN_PRIMARY}">Add</button>
    </form>`;
  if (data.chores.length === 0) {
    return `<p class="tile-empty">No chores tracked.</p>${formHtml}`;
  }
  const rows = data.chores.map(c => `
    <div class="row-line">
      <span>
        <strong class="badge-${c.dueStatus}">${c.dueStatus === "overdue" ? "OVERDUE" : "OK"}</strong>
        ${escapeHtml(c.name)} — every ${c.intervalDays}d — last: ${c.lastCompleted ? escapeHtml(c.lastCompleted) : "never"} — streak ${c.streak}
      </span>
      <span>
        <button type="button" class="${BTN_PRIMARY}" data-chore-done="${c.id}">Mark done</button>
        <button type="button" class="${BTN_DANGER}" data-chore-delete="${c.id}">Delete</button>
      </span>
    </div>`).join("");

  return `${rows}${formHtml}`;
}

// ---------------------------------------------------------------------------
// Task watchdog strip — one small pill per scheduled task, sourced from
// /api/task-watchdog. Purely informational (no click-to-expand); hover title
// carries the last-known-good timestamp for anyone who wants more detail.
// ---------------------------------------------------------------------------

function formatWatchdogTimestamp(iso) {
  if (!iso) return "no successful run recorded yet";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "no successful run recorded yet";
  return `last known good: ${d.toLocaleString()}`;
}

function renderWatchdogStrip(data) {
  if (!data.available || !Array.isArray(data.tasks) || data.tasks.length === 0) {
    return `<span class="watchdog-empty">Task watchdog: no run yet</span>`;
  }
  return data.tasks.map(t => {
    const status = ["healthy", "retrying", "failed"].includes(t.status) ? t.status : "unknown";
    const title = `${t.label} — ${status}${status === "failed" ? ` after ${t.attempts} attempts` : ""} — ${formatWatchdogTimestamp(t.lastKnownGoodAt)}`;
    return `<span class="watchdog-item watchdog-${status}" title="${escapeHtml(title)}"><span class="watchdog-dot"></span>${escapeHtml(t.label)}</span>`;
  }).join("");
}

// ---------------------------------------------------------------------------
// Data loading — headline + body content refreshed together. Bodies whose
// tile currently contains focus (e.g. mid-typing in an add form) are skipped
// for that cycle so periodic polling never clobbers in-progress input.
// ---------------------------------------------------------------------------

async function refreshAll(force = false) {
  try {
    const [summary, goals, projects, jobSearch, events, chores, emailTriage, jobDiscovery, networking, taskWatchdog, correlations, weeklyRetro] = await Promise.all([
      fetchJson("/api/summary"),
      fetchJson("/api/goals"),
      fetchJson("/api/projects"),
      fetchJson("/api/job-search"),
      fetchJson("/api/events"),
      fetchJson("/api/chores"),
      fetchJson("/api/email-triage"),
      fetchJson("/api/job-discovery"),
      fetchJson("/api/networking"),
      fetchJson("/api/task-watchdog"),
      fetchJson("/api/correlations"),
      fetchJson("/api/weekly-retro"),
    ]);
    renderHeadlines(summary);
    renderMorningBriefReadiness(summary);
    setHtmlIfNotFocused("tile-job-search-body", renderJobSearchBody(jobSearch), force);
    setHtmlIfNotFocused("tile-goals-body", renderGoalsBody(goals), force);
    setHtmlIfNotFocused("tile-projects-body", renderProjectsBody(projects), force);
    setHtmlIfNotFocused("tile-get-active-body", renderEventsBody(events), force);
    setHtmlIfNotFocused("tile-household-body", renderHouseholdBody(chores), force);
    setHtmlIfNotFocused("tile-email-triage-body", renderEmailTriageBody(emailTriage), force);
    setHtmlIfNotFocused("tile-job-discovery-body", renderJobDiscoveryBody(jobDiscovery, correlations), force);
    setHtmlIfNotFocused("tile-networking-body", renderNetworkingBody(networking), force);
    setHtmlIfNotFocused("watchdog-strip", renderWatchdogStrip(taskWatchdog), force);
    renderWeeklyRetroHeadline(weeklyRetro);
    setHtmlIfNotFocused("tile-weekly-retro-body", renderWeeklyRetroBody(weeklyRetro), force);
  } catch (err) {
    console.error("Failed to refresh dashboard", err);
  }
}

// ---------------------------------------------------------------------------
// Event delegation — one set of listeners on document handles every tile's
// forms/buttons/selects, so re-rendering a tile body never requires
// re-attaching handlers.
// ---------------------------------------------------------------------------

function setMassState(state) {
  const mass = document.getElementById("jarvis-mass");
  if (mass) mass.className = `jarvis-mass ${state}`;
}

function renderMorningBriefReadiness(data) {
  if (morningBriefBusy) return; // don't stomp an in-progress playback
  const button = document.getElementById("morning-brief-button");
  const statusEl = document.getElementById("morning-brief-status");
  if (!button) return;
  button.disabled = !data.morningBrief.ready;
  if (statusEl) statusEl.textContent = data.morningBrief.ready ? "" : "not ready yet";
}

async function playMorningBrief() {
  const button = document.getElementById("morning-brief-button");
  const statusEl = document.getElementById("morning-brief-status");
  const scriptEl = document.getElementById("morning-brief-script");
  morningBriefBusy = true;
  button.disabled = true;
  scriptEl.classList.add("hidden");
  setMassState("waking");
  statusEl.textContent = "waking up...";
  try {
    const res = await fetch("/api/morning-brief/play", { method: "POST" });
    const contentType = res.headers.get("Content-Type") || "";
    if (res.ok && contentType.startsWith("audio/")) {
      const blob = await res.blob();
      const audio = document.getElementById("morning-brief-audio");
      audio.src = URL.createObjectURL(blob);
      setMassState("talking");
      statusEl.textContent = "speaking...";
      audio.onended = () => {
        setMassState("idle");
        statusEl.textContent = "";
        button.disabled = false;
        morningBriefBusy = false;
      };
      await audio.play();
      return;
    }
    const data = await res.json();
    if (!res.ok) {
      setMassState("idle");
      statusEl.textContent = data.error || "not ready yet";
      button.disabled = true;
      morningBriefBusy = false;
      return;
    }
    setMassState("idle");
    statusEl.textContent = "audio unavailable — showing text";
    scriptEl.textContent = data.script;
    scriptEl.classList.remove("hidden");
    button.disabled = false;
    morningBriefBusy = false;
  } catch (err) {
    setMassState("idle");
    statusEl.textContent = "something went wrong";
    button.disabled = false;
    morningBriefBusy = false;
  }
}

function initMorningBrief() {
  const button = document.getElementById("morning-brief-button");
  if (button) button.addEventListener("click", playMorningBrief);
}

function renderAssistantHistory(data) {
  const el = document.getElementById("assistant-history");
  if (!el) return;
  const messages = (data.messages || [])
    .map(m => `<div class="chat-message role-${m.role}">${escapeHtml(m.content)}</div>`)
    .join("");
  el.innerHTML = messages || `<p class="tile-empty">No messages yet — ask it something.</p>`;
  el.scrollTop = el.scrollHeight;
}

async function loadAssistantHistory() {
  try {
    const data = await fetchJson("/api/assistant/history");
    renderAssistantHistory(data);
  } catch (err) {
    console.error("Failed to load assistant history", err);
  }
}

async function sendAssistantMessage(text) {
  const historyEl = document.getElementById("assistant-history");
  assistantSending = true;
  const pending = document.createElement("div");
  pending.className = "chat-message role-pending";
  pending.textContent = "thinking...";
  historyEl.appendChild(pending);
  historyEl.scrollTop = historyEl.scrollHeight;
  try {
    await postJson("/api/assistant/message", { text });
  } finally {
    assistantSending = false;
    await loadAssistantHistory();
  }
}

function initAssistantChat() {
  const form = document.getElementById("assistant-form");
  if (!form) return;
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const input = document.getElementById("assistant-input");
    const text = input.value.trim();
    if (!text || assistantSending) return;
    input.value = "";
    await sendAssistantMessage(text);
  });
  loadAssistantHistory();
}

document.addEventListener("submit", async e => {
  if (e.target.id === "add-goal-form") {
    e.preventDefault();
    const title = document.getElementById("new-goal-title").value;
    const notes = document.getElementById("new-goal-notes").value;
    await postJson("/api/goals/long-term", { title, notes });
    refreshAll(true);
  } else if (e.target.id === "add-item-form") {
    e.preventDefault();
    const text = document.getElementById("new-item-text").value;
    await postJson("/api/goals/daily/item", { text });
    refreshAll(true);
  } else if (e.target.id === "add-project-form") {
    e.preventDefault();
    const title = document.getElementById("new-project-title").value;
    const notes = document.getElementById("new-project-notes").value;
    await postJson("/api/projects", { title, notes });
    refreshAll(true);
  } else if (e.target.id === "add-chore-form") {
    e.preventDefault();
    const name = document.getElementById("new-chore-name").value;
    const intervalDays = Number(document.getElementById("new-chore-interval").value);
    await postJson("/api/chores", { name, intervalDays });
    refreshAll(true);
  } else if (e.target.id === "add-networking-form") {
    e.preventDefault();
    const contact_name = document.getElementById("new-networking-contact").value;
    const company = document.getElementById("new-networking-company").value;
    const channel = document.getElementById("new-networking-channel").value;
    const summary = document.getElementById("new-networking-summary").value;
    const introduced_by = document.getElementById("new-networking-introduced-by").value;
    await postJson("/api/networking", { contact_name, company, channel, summary, introduced_by });
    refreshAll(true);
  }
});

document.addEventListener("change", async e => {
  if (e.target.classList.contains("status-select")) {
    await postJson(`/api/goals/long-term/${e.target.dataset.goalId}/status`, { status: e.target.value });
    refreshAll(true);
  } else if (e.target.classList.contains("project-status-select")) {
    await postJson(`/api/projects/${e.target.dataset.projectId}/status`, { status: e.target.value });
    refreshAll(true);
  } else if (e.target.matches("[data-item-index]")) {
    await postJson(`/api/goals/daily/item/${e.target.dataset.itemIndex}/toggle`, {});
    refreshAll(true);
  } else if (e.target.classList.contains("job-search-status-select")) {
    await postJson("/api/job-search/status", { url: e.target.dataset.jobSearchUrl, status: e.target.value });
    refreshAll(true);
  }
});

document.addEventListener("click", async e => {
  const triageButton = e.target.closest("[data-triage-status]");
  if (triageButton) {
    await postJson(triageButton.dataset.triageStatus, { status: triageButton.dataset.triageValue });
    refreshAll(true);
    return;
  }
  const promoteButton = e.target.closest("[data-job-discovery-promote]");
  if (promoteButton) {
    await fetch(`/api/job-discovery/${encodeURIComponent(promoteButton.dataset.jobDiscoveryPromote)}/promote`, { method: "POST" });
    refreshAll(true);
    return;
  }
  const jobDiscoveryDismissButton = e.target.closest("[data-job-discovery-dismiss]");
  if (jobDiscoveryDismissButton) {
    await fetch(`/api/job-discovery/${encodeURIComponent(jobDiscoveryDismissButton.dataset.jobDiscoveryDismiss)}/dismiss`, { method: "POST" });
    refreshAll(true);
    return;
  }
  const applyButton = e.target.closest("[data-job-discovery-apply]");
  if (applyButton) {
    const id = applyButton.dataset.jobDiscoveryApply;
    jobDiscoveryApplyState[id] = { status: "running" };
    refreshAll(true);
    try {
      const res = await fetch(`/api/job-discovery/${encodeURIComponent(id)}/apply`, { method: "POST" });
      const body = await res.json();
      if (!res.ok) {
        jobDiscoveryApplyState[id] = { status: "error", error: body.error || "request failed" };
      } else {
        jobDiscoveryApplyState[id] = {
          status: "done",
          summary: body.summary,
          resumeFile: body.resumeFile,
          coverLetterFile: body.coverLetterFile,
          recruiterSuggestion: body.recruiterSuggestion,
        };
      }
    } catch (err) {
      jobDiscoveryApplyState[id] = { status: "error", error: err.message };
    }
    refreshAll(true);
    return;
  }
  const markAppliedButton = e.target.closest("[data-job-discovery-mark-applied]");
  if (markAppliedButton) {
    const id = markAppliedButton.dataset.jobDiscoveryMarkApplied;
    const state = jobDiscoveryApplyState[id] || {};
    await postJson(`/api/job-discovery/${encodeURIComponent(id)}/mark-applied`, {
      resumeFile: state.resumeFile || "",
      coverLetterFile: state.coverLetterFile || "",
    });
    delete jobDiscoveryApplyState[id];
    refreshAll(true);
    return;
  }
  const networkingStatusButton = e.target.closest("[data-networking-id]");
  if (networkingStatusButton) {
    const id = encodeURIComponent(networkingStatusButton.dataset.networkingId);
    const stage = encodeURIComponent(networkingStatusButton.dataset.networkingStage);
    await postJson(`/api/networking/${id}/${stage}/status`, { status: networkingStatusButton.dataset.networkingValue });
    refreshAll(true);
    return;
  }
  const seeMoreButton = e.target.closest(".see-more-toggle");
  if (seeMoreButton) {
    const target = document.getElementById(seeMoreButton.dataset.target);
    if (target) {
      const nowHidden = target.classList.toggle("hidden");
      seeMoreButton.textContent = nowHidden ? seeMoreButton.dataset.moreLabel : seeMoreButton.dataset.lessLabel;
    }
    return;
  }
  const doneButton = e.target.closest("[data-chore-done]");
  if (doneButton) {
    await postJson(`/api/chores/${doneButton.dataset.choreDone}/done`, {});
    refreshAll(true);
    return;
  }
  const deleteButton = e.target.closest("[data-chore-delete]");
  if (deleteButton) {
    await fetch(`/api/chores/${deleteButton.dataset.choreDelete}`, { method: "DELETE" });
    refreshAll(true);
  }
});

// Ambient background scenery (sky/sun/water/clouds + occasional bird/surfer
// sprites) now lives in scenery.js as a self-contained canvas renderer.

initMorningBrief();
initAssistantChat();
refreshAll();
setInterval(refreshAll, REFRESH_INTERVAL_MS);
