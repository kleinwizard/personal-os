const path = require("path");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");
const { readGoals } = require("../lib/goals_store");

const GOALS_PATH = path.join(__dirname, "..", "data", "goals.json");
const USAGE = "Usage: node get_goals_progress.js";

runCli(() => {
  parseFixedArgs(process.argv, 0, USAGE);
  console.log(JSON.stringify(readGoals(GOALS_PATH), null, 2));
});
