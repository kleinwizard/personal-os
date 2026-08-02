// personal-os/test_projects_store.js
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  readProjects, writeProjects, addProject, updateProjectStatus,
} = require("./lib/projects_store");

const TMP = path.join(os.tmpdir(), `projects_store_test_${Date.now()}.json`);

function testReadProjectsCreatesDefaultIfMissing() {
  if (fs.existsSync(TMP)) fs.unlinkSync(TMP);
  const data = readProjects(TMP);
  assert.deepStrictEqual(data, { projects: [] });
  assert(fs.existsSync(TMP), "should have created the file");
  console.log("PASS: testReadProjectsCreatesDefaultIfMissing");
}

function testWriteReadRoundTrip() {
  const data = { projects: [{ id: "p1", title: "Dawn", notes: "", status: "active" }] };
  writeProjects(TMP, data);
  const reread = readProjects(TMP);
  assert.deepStrictEqual(reread, data);
  console.log("PASS: testWriteReadRoundTrip");
}

function testAddProject() {
  let data = { projects: [] };
  data = addProject(data, { title: "Somewhere", notes: "Pitch deck stage" });
  assert.strictEqual(data.projects.length, 1);
  assert.strictEqual(data.projects[0].title, "Somewhere");
  assert.strictEqual(data.projects[0].status, "active");
  assert(data.projects[0].id, "should have generated an id");
  console.log("PASS: testAddProject");
}

function testUpdateProjectStatus() {
  let data = { projects: [{ id: "p1", title: "X", notes: "", status: "active" }] };
  data = updateProjectStatus(data, "p1", "paused");
  assert.strictEqual(data.projects[0].status, "paused");
  console.log("PASS: testUpdateProjectStatus");
}

function testUpdateProjectStatusThrowsOnUnknownId() {
  const data = { projects: [] };
  assert.throws(() => updateProjectStatus(data, "nope", "done"), /project not found/);
  console.log("PASS: testUpdateProjectStatusThrowsOnUnknownId");
}

function testUpdateProjectStatusThrowsOnInvalidStatus() {
  const data = { projects: [{ id: "p1", title: "X", notes: "", status: "active" }] };
  assert.throws(() => updateProjectStatus(data, "p1", "bogus"), /invalid status/);
  console.log("PASS: testUpdateProjectStatusThrowsOnInvalidStatus");
}

testReadProjectsCreatesDefaultIfMissing();
testWriteReadRoundTrip();
testAddProject();
testUpdateProjectStatus();
testUpdateProjectStatusThrowsOnUnknownId();
testUpdateProjectStatusThrowsOnInvalidStatus();
fs.unlinkSync(TMP);
console.log("PASS: all projects_store tests");
