const path = require("path");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");
const { readGoals, writeGoals, addLongTermGoal } = require("../lib/goals_store");

const GOALS_PATH = path.join(__dirname, "..", "data", "goals.json");
const USAGE = "Usage: node add_goal.js <title> <notes>";

runCli(() => {
  const [title, notes] = parseFixedArgs(process.argv, 2, USAGE);
  const data = addLongTermGoal(readGoals(GOALS_PATH), { title, notes });
  writeGoals(GOALS_PATH, data);
  console.log(JSON.stringify(data, null, 2));
});
