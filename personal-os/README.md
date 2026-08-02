# Personal OS

A local, single-user "Jarvis-style" dashboard: one Node.js process serving a
canvas-animated dashboard that tracks a job search, triages email, manages
household chores/goals/networking follow-ups, and talks to an AI assistant
that can act on your behalf (add a chore, promote a job candidate, trigger a
scan) — all backed by scheduled background agents instead of a human clicking
"refresh."

## Why this is worth a look

- **Zero runtime dependencies.** There is no `package.json`. The entire
  server — HTTP routing, static file serving, JSON data stores, CLI
  shell-outs — is built on Node's built-in `http`, `fs`, `path`, and
  `child_process` modules. Nothing to `npm install`, nothing to audit for
  supply-chain risk.
- **Tests are load-bearing.** 28 `test_*.js` files sit next to the modules
  they cover (`lib/goals_store.js` / `test_goals_store.js`, etc.), run
  directly with `node`, and cover the store layer, every HTTP route, the
  assistant's action surface, and the scheduled-agent CLIs. They are the
  reason the refactors in this repo were safe to make.
- **Two real security fixes, not hypothetical ones:**
  - The static file server's path-traversal guard checked
    `resolved.startsWith(PUBLIC_DIR)` — a string-prefix test that a sibling
    directory like `public-fake` also satisfies. It now requires an actual
    `path.sep` boundary. The same pass caught the server listening on all
    interfaces while logging `localhost`; it is now bound explicitly to
    `127.0.0.1`, so personal data is never reachable from other devices on
    the network.
  - An argv-smuggling bug in the Job Discovery/Job Search routes: a
    candidate id or URL shaped like a CLI flag (e.g. `--tracker-file`)
    passed input validation and was placed as a positional argument in an
    `execFile` call *ahead of* the server's own `--tracker-file` /
    `--candidates-file` flags. The downstream CLIs locate flags with
    `indexOf` + `splice` rather than a real argv parser, so a flag-shaped
    value could desync which value each flag actually bound to. Fixed with a
    stricter id pattern, a shared `isFlagLike()` guard, and regression tests
    on the promote/dismiss and status-update routes.
- **Scheduled-task infrastructure with its own health monitoring.** Seven
  background agents run on a schedule (`scripts/run_*.ps1` +
  `scripts/task_watchdog.js`): a twice-weekly "Get Active" events scan,
  hourly email triage (a mechanical pass and a judgment pass), morning brief
  compilation, and a networking-reminder recheck. A watchdog layer
  (`lib/task_health_store.js`) tracks confirm/retry state per task, so a
  silently-failed scheduled run surfaces instead of going unnoticed.
- **The assistant is a real actuator, not a chat toy.** `assistant_actions/`
  is a catalog of discrete, individually-tested actions (`add_chore`,
  `promote_job_candidate`, `trigger_email_triage_scan`, ...) that the chat
  assistant can invoke. Read actions, write actions, trigger actions, and
  destructive actions are tested and reasoned about separately (see
  `test_assistant_actions_read.js` / `_write.js` / `_destructive.js` /
  `_trigger.js`).

## Architecture

```
server.js               Single Node http server (no framework), all routing
lib/                    Data stores (read/write JSON) + readers + business logic
  *_store.js            One store per domain (goals, chores, email triage,
                        networking reminders, task health, assistant chat, ...)
  *_reader.js           Read-only adapters over external data (job search,
                        job discovery, networking log)
  correlations.js       Cross-tile pattern matching (e.g. job discovery x
                        networking)
  elevenlabs_client.js  Thin wrapper for optional voice synthesis
assistant_actions/      The assistant's action surface — one file per action,
                        each independently testable
scripts/                PowerShell entry points for the 7 scheduled tasks +
                        task_watchdog.js + the prompts each agent runs
public/                 Canvas-animated dashboard frontend (Golden Hour theme)
data/                   Local JSON "database" (see note below)
fixtures/               Sample CSVs used by the test suite
test_*.js               One test file per module, run directly with `node`
```

## Running it

```bash
cd personal-os
node server.js
```

Then open `http://127.0.0.1:7373`.

Run the test suite with `node test_api.js`, or any other `test_*.js` file
directly — there is no test runner to install.

On Windows, `scripts/start_personal_os.ps1` starts the server if it isn't
already listening and opens the dashboard in its own Chrome app window. Wiring
it to a logon-triggered Scheduled Task makes the dashboard open automatically
at every login.

## Get Active

A twice-weekly scan agent (Sunday and Wednesday, 6:00 PM) searches for local
events matching `data/taste_profile.md` and writes `data/events.json`. Edit
`data/taste_profile.md` to change what gets surfaced;
`scripts/get_active_scan_prompt.txt` is the exact prompt the scheduled agent
runs.

## Note on `data/`

This is a personal, single-user dashboard: in normal use `data/*.json` holds
real running state — goals, chores, triaged email, networking follow-ups.

**In this public copy those files are empty, schema-valid stubs.** The working
copy's contents were personal and included third parties' contact details, so
none of it is published here. Cloning and running the server gives you a
dashboard that boots clean and fills in as you use it; every route serves `200`
against the empty stubs.

Two features read from a sibling repo rather than `data/`: Job Search and Job
Discovery expect a `job-search/job-search/` checkout beside this one (see
`JOB_SEARCH_REPO_DIR` in `server.js`). Without it those two tiles stay empty
and the rest of the dashboard is unaffected.
