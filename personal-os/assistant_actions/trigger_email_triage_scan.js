const path = require("path");
const { spawn } = require("child_process");
const { parseFixedArgs, runCli } = require("../lib/assistant_action_cli");

const SCRIPT_PATH = path.join(__dirname, "..", "scripts", "run_email_triage_judgment.ps1");
const USAGE = "Usage: node trigger_email_triage_scan.js";

runCli(() => {
  parseFixedArgs(process.argv, 0, USAGE);
  const child = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", SCRIPT_PATH], { detached: true, stdio: "ignore" });
  child.unref();
  console.log(`Triggered Email Triage judgment scan (pid ${child.pid}) — check the dashboard tile once it finishes.`);
});
