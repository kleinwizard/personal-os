// personal-os/lib/elevenlabs_client.js
const https = require("https");

const DEFAULT_VOICE_ID = "21m00Tcm4TlvDq8ikWAM"; // ElevenLabs public sample voice ("Rachel")

function synthesizeSpeech(text, { apiKey, voiceId } = {}) {
  return new Promise((resolve, reject) => {
    if (!apiKey) {
      reject(new Error("ELEVENLABS_API_KEY not set"));
      return;
    }
    const payload = JSON.stringify({
      text,
      model_id: "eleven_monolingual_v1",
      voice_settings: { stability: 0.5, similarity_boost: 0.75 },
    });
    const req = https.request(
      {
        hostname: "api.elevenlabs.io",
        path: `/v1/text-to-speech/${voiceId || DEFAULT_VOICE_ID}`,
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          "Accept": "audio/mpeg",
          "Content-Length": Buffer.byteLength(payload),
        },
      },
      res => {
        if (res.statusCode !== 200) {
          let errBody = "";
          res.on("data", chunk => { errBody += chunk; });
          res.on("end", () => reject(new Error(`ElevenLabs API error ${res.statusCode}: ${errBody}`)));
          return;
        }
        const chunks = [];
        res.on("data", chunk => chunks.push(chunk));
        res.on("end", () => resolve(Buffer.concat(chunks)));
      },
    );
    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

module.exports = { synthesizeSpeech, DEFAULT_VOICE_ID };
