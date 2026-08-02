// personal-os/lib/assistant_chat_store.js
const fs = require("fs");

const VALID_ROLES = new Set(["user", "assistant"]);
const MAX_MESSAGES = 50;

function defaultData() {
  return { messages: [] };
}

function readAssistantChat(filePath) {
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

function validateMessage(message, index) {
  if (!VALID_ROLES.has(message.role)) {
    throw new Error(`messages[${index}]: invalid role "${message.role}"`);
  }
  if (typeof message.content !== "string" || message.content.length === 0) {
    throw new Error(`messages[${index}]: content must be a non-empty string`);
  }
  if (typeof message.timestamp !== "string" || message.timestamp.length === 0) {
    throw new Error(`messages[${index}]: timestamp must be a non-empty string`);
  }
}

function writeAssistantChat(filePath, data) {
  if (!Array.isArray(data.messages)) {
    throw new Error("messages must be an array");
  }
  data.messages.forEach(validateMessage);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

function appendMessage(data, message) {
  const updated = [...data.messages, message];
  const trimmed = updated.length > MAX_MESSAGES ? updated.slice(updated.length - MAX_MESSAGES) : updated;
  return { ...data, messages: trimmed };
}

module.exports = { VALID_ROLES, readAssistantChat, writeAssistantChat, appendMessage };
