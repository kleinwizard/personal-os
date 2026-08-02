// personal-os/lib/morning_brief_store.js
const fs = require("fs");

function defaultData() {
  return { compiledAt: null, dateFor: null, script: null, sections: { emailHeadline: null, newJobsCount: null, weatherSummary: null } };
}

function readMorningBrief(filePath) {
  if (!fs.existsSync(filePath)) {
    return { available: false, ...defaultData() };
  }
  try {
    const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return { available: true, ...data };
  } catch (err) {
    return { available: false, ...defaultData() };
  }
}

function validateSections(sections) {
  if (typeof sections !== "object" || sections === null) {
    throw new Error("sections must be an object");
  }
  if (sections.emailHeadline !== null && typeof sections.emailHeadline !== "string") {
    throw new Error("sections.emailHeadline must be a string or null");
  }
  if (typeof sections.newJobsCount !== "number") {
    throw new Error("sections.newJobsCount must be a number");
  }
  if (sections.weatherSummary !== null && typeof sections.weatherSummary !== "string") {
    throw new Error("sections.weatherSummary must be a string or null");
  }
}

function writeMorningBrief(filePath, data) {
  if (typeof data.compiledAt !== "string" || data.compiledAt.length === 0) {
    throw new Error("compiledAt must be a non-empty string");
  }
  if (typeof data.dateFor !== "string" || data.dateFor.length === 0) {
    throw new Error("dateFor must be a non-empty string");
  }
  if (typeof data.script !== "string" || data.script.length === 0) {
    throw new Error("script must be a non-empty string");
  }
  validateSections(data.sections);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

module.exports = { readMorningBrief, writeMorningBrief };
