const path = require("path");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");
const { readChores, withDueStatus, computeLongestStreak, todayStr } = require("../lib/chores_store");

const CHORES_PATH = path.join(__dirname, "..", "data", "chores.json");
const USAGE = "Usage: node get_chore_status.js";

runCli(() => {
  parseFixedArgs(process.argv, 0, USAGE);
  const decorated = withDueStatus(readChores(CHORES_PATH), todayStr());
  const withStreaks = {
    ...decorated,
    chores: decorated.chores.map(c => ({ ...c, longestStreak: computeLongestStreak(c) })),
  };
  console.log(JSON.stringify(withStreaks, null, 2));
});
