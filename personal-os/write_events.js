// personal-os/write_events.js
const fs = require("fs");
const path = require("path");
const { writeEvents } = require("./lib/events_store");

const DEFAULT_EVENTS_PATH = path.join(__dirname, "data", "events.json");

function main() {
  const [, , inputPath, outputPath] = process.argv;
  if (!inputPath) {
    console.error("Usage: node write_events.js <input.json> [outputPath]");
    process.exit(1);
  }
  if (outputPath && outputPath.startsWith("-")) {
    console.error("outputPath must not look like a flag");
    process.exit(1);
  }
  const data = JSON.parse(fs.readFileSync(inputPath, "utf8"));
  const target = outputPath || DEFAULT_EVENTS_PATH;
  writeEvents(target, data);
  console.log(`Wrote ${data.events.length} events to ${target}`);
}

main();
