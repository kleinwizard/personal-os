// personal-os/write_weekly_retro.js
const fs = require("fs");
const path = require("path");
const { writeWeeklyRetro } = require("./lib/weekly_retro_store");

const DEFAULT_PATH = path.join(__dirname, "data", "weekly_retro.json");

function main() {
  const [, , inputPath, outputPath] = process.argv;
  if (!inputPath) {
    console.error("Usage: node write_weekly_retro.js <input.json> [outputPath]");
    process.exit(1);
  }
  if (outputPath && outputPath.startsWith("-")) {
    console.error("outputPath must not look like a flag");
    process.exit(1);
  }
  const data = JSON.parse(fs.readFileSync(inputPath, "utf8"));
  const target = outputPath || DEFAULT_PATH;
  writeWeeklyRetro(target, data);
  console.log(`Wrote weekly retro for week ${data.weekOf}..${data.weekEndDate} to ${target}`);
}

main();
