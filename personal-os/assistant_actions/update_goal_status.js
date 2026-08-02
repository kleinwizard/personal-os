const path = require("path");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");
const { readGoals, writeGoals, updateLongTermGoalStatus } = require("../lib/goals_store");

const GOALS_PATH = path.join(__dirname, "..", "data", "goals.json");
const USAGE = "Usage: node update_goal_status.js <goalId> <status>";

runCli(() => {
  const [goalId, status] = parseFixedArgs(process.argv, 2, USAGE);
  const data = updateLongTermGoalStatus(readGoals(GOALS_PATH), goalId, status);
  writeGoals(GOALS_PATH, data);
  console.log(JSON.stringify(data, null, 2));
});
