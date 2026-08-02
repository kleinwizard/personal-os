const path = require("path");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");
const { readProjects, writeProjects, addProject } = require("../lib/projects_store");

const PROJECTS_PATH = path.join(__dirname, "..", "data", "projects.json");
const USAGE = "Usage: node add_project.js <title> <notes>";

runCli(() => {
  const [title, notes] = parseFixedArgs(process.argv, 2, USAGE);
  const data = addProject(readProjects(PROJECTS_PATH), { title, notes });
  writeProjects(PROJECTS_PATH, data);
  console.log(JSON.stringify(data, null, 2));
});
