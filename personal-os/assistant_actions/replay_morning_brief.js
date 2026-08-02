const path = require("path");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");
const { readMorningBrief } = require("../lib/morning_brief_store");

const MORNING_BRIEF_PATH = path.join(__dirname, "..", "data", "morning_brief.json");
const USAGE = "Usage: node replay_morning_brief.js";

runCli(() => {
  parseFixedArgs(process.argv, 0, USAGE);
  const brief = readMorningBrief(MORNING_BRIEF_PATH);
  if (!brief.available) {
    console.log("No morning brief has been compiled yet.");
    return;
  }
  console.log(`Morning brief for ${brief.dateFor}:\n${brief.script}\n\n(Note: this relays the text only — actual audio playback happens via the "Start your morning" button on the dashboard, not from chat, to avoid an unplanned ElevenLabs call.)`);
});
