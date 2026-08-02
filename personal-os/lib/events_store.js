// personal-os/lib/events_store.js
const fs = require("fs");

const VALID_CATEGORIES = new Set(["rave", "concert", "jazz", "vinyl", "lecture", "hike", "screening"]);

function defaultData() {
  return { scannedAt: null, weekOf: null, events: [] };
}

function readEvents(filePath) {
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

function validateEvent(event, index) {
  for (const field of ["title", "category", "date", "time", "location", "link", "note"]) {
    if (typeof event[field] !== "string" || event[field].length === 0) {
      throw new Error(`event[${index}]: missing or empty field "${field}"`);
    }
  }
  if (!VALID_CATEGORIES.has(event.category)) {
    throw new Error(`event[${index}]: invalid category "${event.category}"`);
  }
}

function writeEvents(filePath, data) {
  if (typeof data.weekOf !== "string" || data.weekOf.length === 0) {
    throw new Error("weekOf must be a non-empty string");
  }
  if (typeof data.scannedAt !== "string" || data.scannedAt.length === 0) {
    throw new Error("scannedAt must be a non-empty string");
  }
  if (!Array.isArray(data.events)) {
    throw new Error("events must be an array");
  }
  data.events.forEach(validateEvent);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

module.exports = { VALID_CATEGORIES, readEvents, writeEvents, validateEvent };
