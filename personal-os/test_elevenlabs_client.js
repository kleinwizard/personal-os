const assert = require("assert");
const { synthesizeSpeech } = require("./lib/elevenlabs_client");

async function testRejectsWhenNoApiKey() {
  await assert.rejects(() => synthesizeSpeech("hello", {}), /ELEVENLABS_API_KEY not set/);
  console.log("PASS: testRejectsWhenNoApiKey");
}

(async () => {
  await testRejectsWhenNoApiKey();
  console.log("PASS: all elevenlabs_client tests");
})();
