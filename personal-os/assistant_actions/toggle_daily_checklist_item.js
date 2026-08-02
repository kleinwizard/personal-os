const path = require("path");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");
const { readGoals, writeGoals, toggleChecklistItem } = require("../lib/goals_store");

const GOALS_PATH = path.join(__dirname, "..", "data", "goals.json");
const USAGE = "Usage: node toggle_daily_checklist_item.js <index>";

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

runCli(() => {
  const [indexStr] = parseFixedArgs(process.argv, 1, USAGE);
  const data = toggleChecklistItem(readGoals(GOALS_PATH), todayStr(), Number(indexStr));
  writeGoals(GOALS_PATH, data);
  console.log(JSON.stringify(data, null, 2));
});
