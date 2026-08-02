const path = require("path");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");
const { readProjects } = require("../lib/projects_store");

const PROJECTS_PATH = path.join(__dirname, "..", "data", "projects.json");
const USAGE = "Usage: node get_projects_status.js";

runCli(() => {
  parseFixedArgs(process.argv, 0, USAGE);
  console.log(JSON.stringify(readProjects(PROJECTS_PATH), null, 2));
});
