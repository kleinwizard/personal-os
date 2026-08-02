// personal-os/write_morning_brief.js
const fs = require("fs");
const path = require("path");
const { writeMorningBrief } = require("./lib/morning_brief_store");

const DEFAULT_PATH = path.join(__dirname, "data", "morning_brief.json");

function main() {
  const [, , inputPath, outputPath] = process.argv;
  if (!inputPath) {
    console.error("Usage: node write_morning_brief.js <input.json> [outputPath]");
    process.exit(1);
  }
  if (outputPath && outputPath.startsWith("-")) {
    console.error("outputPath must not look like a flag");
    process.exit(1);
  }
  const data = JSON.parse(fs.readFileSync(inputPath, "utf8"));
  const target = outputPath || DEFAULT_PATH;
  writeMorningBrief(target, data);
  console.log(`Wrote morning brief for ${data.dateFor} to ${target}`);
}

main();
