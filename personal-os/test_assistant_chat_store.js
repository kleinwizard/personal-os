const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { readAssistantChat, writeAssistantChat, appendMessage, VALID_ROLES } = require("./lib/assistant_chat_store");

const TMP = path.join(os.tmpdir(), `assistant_chat_store_test_${Date.now()}.json`);

function testReadReturnsUnavailableWhenMissing() {
  if (fs.existsSync(TMP)) fs.unlinkSync(TMP);
  const data = readAssistantChat(TMP);
  assert.strictEqual(data.available, false);
  assert.deepStrictEqual(data.messages, []);
  console.log("PASS: testReadReturnsUnavailableWhenMissing");
}

function testWriteThenReadRoundTrip() {
  const payload = { messages: [{ role: "user", content: "hi", timestamp: "2026-07-23T09:00:00Z" }] };
  writeAssistantChat(TMP, payload);
  const reread = readAssistantChat(TMP);
  assert.strictEqual(reread.available, true);
  assert.strictEqual(reread.messages.length, 1);
  console.log("PASS: testWriteThenReadRoundTrip");
}

function testWriteThrowsOnInvalidRole() {
  const payload = { messages: [{ role: "bogus", content: "hi", timestamp: "2026-07-23T09:00:00Z" }] };
  assert.throws(() => writeAssistantChat(TMP, payload), /invalid role/);
  console.log("PASS: testWriteThrowsOnInvalidRole");
}

function testAppendMessageTrimsToLast50() {
  let data = { messages: Array.from({ length: 50 }, (_, i) => ({ role: "user", content: `msg${i}`, timestamp: "2026-07-23T09:00:00Z" })) };
  data = appendMessage(data, { role: "assistant", content: "new one", timestamp: "2026-07-23T09:01:00Z" });
  assert.strictEqual(data.messages.length, 50);
  assert.strictEqual(data.messages[0].content, "msg1", "oldest message should have been dropped");
  assert.strictEqual(data.messages[49].content, "new one");
  console.log("PASS: testAppendMessageTrimsToLast50");
}

function testValidRoles() {
  assert.deepStrictEqual([...VALID_ROLES].sort(), ["assistant", "user"]);
  console.log("PASS: testValidRoles");
}

testReadReturnsUnavailableWhenMissing();
testWriteThenReadRoundTrip();
testWriteThrowsOnInvalidRole();
testAppendMessageTrimsToLast50();
testValidRoles();
fs.unlinkSync(TMP);
console.log("PASS: all assistant_chat_store tests");
