// personal-os/test_correlations.js
const assert = require("assert");
const { normalizeCompanyName, findCorrelations } = require("./lib/correlations");

function testFindsMatchWhenCompanyInBothNewCandidatesAndContacts() {
  const candidates = [
    { id: "c1", company: "Databricks", role: "PM Intern", url: "https://example.com/1", category: "apm", status: "new" },
  ];
  const contacts = [
    { contact_name: "Jamie Rivera", company: "Databricks", date: "2026-06-10" },
  ];
  const matches = findCorrelations(candidates, contacts);
  assert.strictEqual(matches.length, 1);
  assert.strictEqual(matches[0].candidateId, "c1");
  assert.strictEqual(matches[0].contactName, "Jamie Rivera");
  assert.strictEqual(matches[0].company, "Databricks");
  console.log("PASS: testFindsMatchWhenCompanyInBothNewCandidatesAndContacts");
}

function testCaseInsensitiveMatch() {
  const candidates = [{ id: "c1", company: "DataBricks", role: "PM Intern", url: "u", category: "apm", status: "new" }];
  const contacts = [{ contact_name: "Jamie", company: "databricks", date: "2026-06-10" }];
  const matches = findCorrelations(candidates, contacts);
  assert.strictEqual(matches.length, 1);
  console.log("PASS: testCaseInsensitiveMatch");
}

function testMatchesWithLegalSuffixVariance() {
  const candidates = [{ id: "c1", company: "Databricks", role: "PM Intern", url: "u", category: "apm", status: "new" }];
  const contacts = [{ contact_name: "Jamie", company: "Databricks Inc.", date: "2026-06-10" }];
  const matches = findCorrelations(candidates, contacts);
  assert.strictEqual(matches.length, 1, "should match despite trailing 'Inc.' variance");
  console.log("PASS: testMatchesWithLegalSuffixVariance");
}

function testNoMatchReturnsEmptyArray() {
  const candidates = [{ id: "c1", company: "Farsight AI", role: "Ops Intern", url: "u", category: "strategy_ops", status: "new" }];
  const contacts = [{ contact_name: "Sam", company: "Unrelated Inc", date: "2026-06-01" }];
  const matches = findCorrelations(candidates, contacts);
  assert.deepStrictEqual(matches, []);
  console.log("PASS: testNoMatchReturnsEmptyArray");
}

function testOnlyConsidersNewStatusCandidates() {
  const candidates = [
    { id: "c1", company: "Databricks", role: "PM Intern", url: "u", category: "apm", status: "promoted" },
    { id: "c2", company: "Databricks", role: "SWE Intern", url: "u2", category: "apm", status: "dismissed" },
  ];
  const contacts = [{ contact_name: "Jamie", company: "Databricks", date: "2026-06-10" }];
  const matches = findCorrelations(candidates, contacts);
  assert.deepStrictEqual(matches, [], "promoted/dismissed candidates must not surface a correlation");
  console.log("PASS: testOnlyConsidersNewStatusCandidates");
}

function testMultipleContactsAtSameCompanyProduceMultipleMatches() {
  const candidates = [{ id: "c1", company: "Databricks", role: "PM Intern", url: "u", category: "apm", status: "new" }];
  const contacts = [
    { contact_name: "Jamie", company: "Databricks", date: "2026-06-10" },
    { contact_name: "Alex", company: "Databricks", date: "2026-05-01" },
  ];
  const matches = findCorrelations(candidates, contacts);
  assert.strictEqual(matches.length, 2);
  console.log("PASS: testMultipleContactsAtSameCompanyProduceMultipleMatches");
}

function testMessageFormat() {
  const candidates = [{ id: "c1", company: "Databricks", role: "PM Intern (Summer 2026)", url: "u", category: "apm", status: "new" }];
  const contacts = [{ contact_name: "Jamie Rivera", company: "Databricks", date: "2026-06-10" }];
  const matches = findCorrelations(candidates, contacts);
  assert.strictEqual(
    matches[0].message,
    "You know Jamie Rivera at Databricks — there's an open PM Intern (Summer 2026) posting there.",
  );
  console.log("PASS: testMessageFormat");
}

function testNormalizeCompanyNameStripsSuffixAndPunctuation() {
  assert.strictEqual(normalizeCompanyName("Databricks, Inc."), "databricks");
  assert.strictEqual(normalizeCompanyName("Databricks"), "databricks");
  assert.strictEqual(normalizeCompanyName("  Acme   Corp  "), "acme");
  console.log("PASS: testNormalizeCompanyNameStripsSuffixAndPunctuation");
}

function testEmptyInputsReturnEmptyArray() {
  assert.deepStrictEqual(findCorrelations([], []), []);
  assert.deepStrictEqual(findCorrelations(undefined, undefined), []);
  console.log("PASS: testEmptyInputsReturnEmptyArray");
}

testFindsMatchWhenCompanyInBothNewCandidatesAndContacts();
testCaseInsensitiveMatch();
testMatchesWithLegalSuffixVariance();
testNoMatchReturnsEmptyArray();
testOnlyConsidersNewStatusCandidates();
testMultipleContactsAtSameCompanyProduceMultipleMatches();
testMessageFormat();
testNormalizeCompanyNameStripsSuffixAndPunctuation();
testEmptyInputsReturnEmptyArray();
console.log("PASS: all correlations tests");
