// personal-os/lib/job_discovery_reader.js
const fs = require("fs");

// Display-only cap: candidates.json keeps its full discovery history — this
// only bounds how many "new" candidates the dashboard tile shows, sorted
// newest-first by foundAt. Candidates beyond the cap stay in the file and
// remain reachable through the CLIs; they just roll off the visible list.
const MAX_NEW_CANDIDATES_SHOWN = 50;

function defaultData() {
  return { candidates: [] };
}

function readJobDiscoveryCandidates(filePath) {
  if (!fs.existsSync(filePath)) {
    return { available: false, ...defaultData(), newCount: 0 };
  }
  try {
    const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
    const allCandidates = Array.isArray(data.candidates) ? data.candidates : [];
    const newCandidates = allCandidates.filter(c => c.status === "new");
    const newCount = newCandidates.length;
    const cappedNew = newCandidates
      .slice()
      .sort((a, b) => (a.foundAt < b.foundAt ? 1 : a.foundAt > b.foundAt ? -1 : 0))
      .slice(0, MAX_NEW_CANDIDATES_SHOWN);
    const otherCandidates = allCandidates.filter(c => c.status !== "new");
    return { available: true, candidates: [...cappedNew, ...otherCandidates], newCount };
  } catch (err) {
    return { available: false, ...defaultData(), newCount: 0 };
  }
}

module.exports = { readJobDiscoveryCandidates, MAX_NEW_CANDIDATES_SHOWN };
