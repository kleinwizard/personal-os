const path = require("path");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");
const { readChores, writeChores, addChore, withDueStatus, todayStr } = require("../lib/chores_store");

const CHORES_PATH = path.join(__dirname, "..", "data", "chores.json");
const USAGE = "Usage: node add_chore.js <name> <intervalDays>";

runCli(() => {
  const [name, intervalDaysStr] = parseFixedArgs(process.argv, 2, USAGE);
  const intervalDays = Number(intervalDaysStr);
  const data = addChore(readChores(CHORES_PATH), { name, intervalDays });
  writeChores(CHORES_PATH, data);
  console.log(JSON.stringify(withDueStatus(data, todayStr()), null, 2));
});
