// personal-os/test_networking_reader.js
const assert = require("assert");
const path = require("path");
const { readNetworkingLog, networkingRowId } = require("./lib/networking_reader");

const FIXTURE = path.join(__dirname, "fixtures", "sample_networking.csv");
const MISSING = path.join(__dirname, "fixtures", "does_not_exist.csv");

function testReadsContactsFromCsv() {
  const data = readNetworkingLog(FIXTURE);
  assert.strictEqual(data.available, true);
  assert.strictEqual(data.contacts.length, 2);
  assert.strictEqual(data.contacts[0].contact_name, "Jamie Rivera");
  assert.strictEqual(data.contacts[0].company, "Example Co");
  assert.strictEqual(data.contacts[1].introduced_by, "Jamie Rivera");
  console.log("PASS: testReadsContactsFromCsv");
}

function testReturnsUnavailableWhenFileMissing() {
  const data = readNetworkingLog(MISSING);
  assert.strictEqual(data.available, false);
  assert.deepStrictEqual(data.contacts, []);
  console.log("PASS: testReturnsUnavailableWhenFileMissing");
}

function testNetworkingRowIdIsStableAndUnique() {
  const data = readNetworkingLog(FIXTURE);
  const id0 = networkingRowId(data.contacts[0]);
  const id1 = networkingRowId(data.contacts[1]);
  assert.notStrictEqual(id0, id1);
  assert.strictEqual(id0, networkingRowId(data.contacts[0]), "id must be deterministic for the same row");
  console.log("PASS: testNetworkingRowIdIsStableAndUnique");
}

testReadsContactsFromCsv();
testReturnsUnavailableWhenFileMissing();
testNetworkingRowIdIsStableAndUnique();
console.log("PASS: all networking_reader tests");
