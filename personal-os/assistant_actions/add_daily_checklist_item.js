const path = require("path");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");
const { readGoals, writeGoals, addChecklistItem } = require("../lib/goals_store");

const GOALS_PATH = path.join(__dirname, "..", "data", "goals.json");
const USAGE = "Usage: node add_daily_checklist_item.js <text>";

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

runCli(() => {
  const [text] = parseFixedArgs(process.argv, 1, USAGE);
  const data = addChecklistItem(readGoals(GOALS_PATH), todayStr(), text);
  writeGoals(GOALS_PATH, data);
  console.log(JSON.stringify(data, null, 2));
});
