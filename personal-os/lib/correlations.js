// personal-os/lib/correlations.js
//
// Cross-tile correlation: does a company Job Discovery just found a "new"
// posting at also appear in Aiden's Networking contact list? If so, that's a
// warm-contact lead worth surfacing directly rather than requiring Aiden to
// notice the overlap himself by eye. Pure function -- no fs/network access;
// callers (server.js, assistant_actions/get_correlations.js) do the reading
// of candidates.json / networking.csv and pass the already-loaded arrays in.
//
// Company-name matching is intentionally simple for v1: lowercase, strip
// surrounding punctuation, collapse whitespace, then strip a short list of
// common trailing legal-entity suffixes (Inc, LLC, Corp, ...). This resolves
// "Databricks" vs "Databricks Inc." but does NOT attempt real fuzzy/
// edit-distance matching -- that's deliberately out of scope until a real
// near-miss shows up in practice. The suffix strip only applies at the END
// of the name (not anywhere inside it) so it can't accidentally mangle a
// company whose real name happens to contain one of these words elsewhere.
const LEGAL_SUFFIX_RE = /\s(inc|incorporated|llc|corp|corporation|co|company|ltd|limited|pbc|plc)$/;

function normalizeCompanyName(name) {
  let n = String(name || "").toLowerCase();
  n = n.replace(/[.,]/g, "");
  n = n.replace(/\s+/g, " ").trim();
  n = n.replace(LEGAL_SUFFIX_RE, "");
  return n.trim();
}

// candidates: array of Job Discovery candidate records ({id, company, role,
// url, category, status, ...}). contacts: array of Networking log rows
// ({contact_name, company, ...}). Only "new" candidates are considered --
// a candidate Aiden already promoted/dismissed no longer needs a "you know
// someone there" nudge. Returns one match per (candidate, contact) pair, so
// a company with multiple known contacts surfaces all of them.
function findCorrelations(candidates, contacts) {
  const newCandidates = (candidates || []).filter(c => c.status === "new");
  const contactList = contacts || [];
  const matches = [];
  for (const candidate of newCandidates) {
    const normCandidate = normalizeCompanyName(candidate.company);
    if (!normCandidate) continue;
    for (const contact of contactList) {
      if (normalizeCompanyName(contact.company) !== normCandidate) continue;
      matches.push({
        candidateId: candidate.id,
        company: candidate.company,
        role: candidate.role,
        url: candidate.url,
        category: candidate.category,
        contactName: contact.contact_name,
        contactCompany: contact.company,
        message: `You know ${contact.contact_name} at ${candidate.company} — there's an open ${candidate.role} posting there.`,
      });
    }
  }
  return matches;
}

module.exports = { normalizeCompanyName, findCorrelations };
