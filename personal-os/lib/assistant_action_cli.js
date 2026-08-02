// personal-os/lib/assistant_action_cli.js
function parseFixedArgs(argv, expectedCount, usage) {
  const args = argv.slice(2);
  for (const value of args) {
    if (typeof value === "string" && value.startsWith("-")) {
      throw new Error(`flag-like positional argument not allowed: ${value}`);
    }
  }
  if (args.length !== expectedCount) {
    throw new Error(`expected exactly ${expectedCount} argument(s), got ${args.length}\n${usage}`);
  }
  return args;
}

function runCli(fn) {
  Promise.resolve()
    .then(fn)
    .catch(err => {
      console.error(err.message);
      process.exit(1);
    });
}

module.exports = { parseFixedArgs, runCli };
