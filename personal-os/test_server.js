// personal-os/test_server.js
const assert = require("assert");
const http = require("http");
const { createServer } = require("./server");

function get(server, urlPath) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    http.get(`http://127.0.0.1:${addr.port}${urlPath}`, res => {
      let data = "";
      res.on("data", chunk => { data += chunk; });
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    }).on("error", reject);
  });
}

async function testServesIndexHtml() {
  const server = createServer().listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  const res = await get(server, "/");
  assert.strictEqual(res.status, 200);
  assert(/personal os/i.test(res.body), "index.html should contain a Personal OS marker");
  server.close();
  console.log("PASS: testServesIndexHtml");
}

async function testServesStaticCss() {
  const server = createServer().listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  const res = await get(server, "/style.css");
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.headers["content-type"], "text/css");
  server.close();
  console.log("PASS: testServesStaticCss");
}

async function testReturns404ForUnknownPath() {
  const server = createServer().listen(0);
  await new Promise(resolve => server.once("listening", resolve));
  const res = await get(server, "/does-not-exist.html");
  assert.strictEqual(res.status, 404);
  server.close();
  console.log("PASS: testReturns404ForUnknownPath");
}

(async () => {
  await testServesIndexHtml();
  await testServesStaticCss();
  await testReturns404ForUnknownPath();
  console.log("PASS: all server tests");
})();
