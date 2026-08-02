const path = require("path");
const { spawn } = require("child_process");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");

const SCRIPT_PATH = path.join(__dirname, "..", "scripts", "run_morning_brief_compile.ps1");
const USAGE = "Usage: node trigger_morning_brief_compile.js";

runCli(() => {
  parseFixedArgs(process.argv, 0, USAGE);
  const child = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", SCRIPT_PATH], { detached: true, stdio: "ignore" });
  child.unref();
  console.log(`Triggered Morning Brief compile (pid ${child.pid}) — the button will enable once it finishes.`);
});
