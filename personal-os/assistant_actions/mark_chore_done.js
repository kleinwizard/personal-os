const path = require("path");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");
const { readChores, writeChores, markChoreDone, withDueStatus, todayStr } = require("../lib/chores_store");

const CHORES_PATH = path.join(__dirname, "..", "data", "chores.json");
const USAGE = "Usage: node mark_chore_done.js <choreId>";

runCli(() => {
  const [choreId] = parseFixedArgs(process.argv, 1, USAGE);
  const data = markChoreDone(readChores(CHORES_PATH), choreId);
  writeChores(CHORES_PATH, data);
  console.log(JSON.stringify(withDueStatus(data, todayStr()), null, 2));
});
