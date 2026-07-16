const crypto = require("crypto");
const readline = require("readline");

const ITERATIONS = 210000;

async function readPassword() {
  const supplied = process.argv.slice(2).join(" ");
  if (supplied) {
    console.error("Warning: passing passwords as command arguments can save them in shell history. Prefer running without arguments.");
    return supplied;
  }

  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const originalWrite = rl._writeToOutput;
    rl.stdoutMuted = false;
    rl._writeToOutput = function writeMuted(output) {
      if (!rl.stdoutMuted) return originalWrite.call(rl, output);
      if (output.includes("\n") || output.includes("\r")) return originalWrite.call(rl, output);
      return originalWrite.call(rl, "*");
    };
    process.stdout.write("Admin password: ");
    rl.stdoutMuted = true;
    rl.question("", (answer) => {
      rl.stdoutMuted = false;
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });
}

async function main() {
  const password = await readPassword();
  if (!password || password.length < 8) {
    throw new Error("Password must be at least 8 characters.");
  }
  const salt = crypto.randomBytes(18).toString("base64url");
  const hash = await new Promise((resolve, reject) => {
    crypto.pbkdf2(password, salt, ITERATIONS, 32, "sha256", (error, key) => {
      if (error) reject(error);
      else resolve(key.toString("base64url"));
    });
  });
  console.log(`pbkdf2-sha256$${ITERATIONS}$${salt}$${hash}`);
}

main().catch((error) => {
  console.error(error.message || "Unable to hash password.");
  process.exit(1);
});
