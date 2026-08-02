const assert = require("assert");
const { parseFixedArgs } = require("./lib/assistant_action_cli");

function testParsesExactArgCount() {
  const args = parseFixedArgs(["node", "script.js", "a", "b"], 2, "usage");
  assert.deepStrictEqual(args, ["a", "b"]);
  console.log("PASS: testParsesExactArgCount");
}

function testThrowsOnWrongArgCount() {
  assert.throws(() => parseFixedArgs(["node", "script.js", "a"], 2, "usage"), /expected exactly 2/);
  console.log("PASS: testThrowsOnWrongArgCount");
}

function testThrowsOnFlagLikeArg() {
  assert.throws(() => parseFixedArgs(["node", "script.js", "--evil"], 1, "usage"), /flag-like/);
  console.log("PASS: testThrowsOnFlagLikeArg");
}

function testAllowsZeroArgs() {
  const args = parseFixedArgs(["node", "script.js"], 0, "usage");
  assert.deepStrictEqual(args, []);
  console.log("PASS: testAllowsZeroArgs");
}

testParsesExactArgCount();
testThrowsOnWrongArgCount();
testThrowsOnFlagLikeArg();
testAllowsZeroArgs();
console.log("PASS: all assistant_action_cli tests");
