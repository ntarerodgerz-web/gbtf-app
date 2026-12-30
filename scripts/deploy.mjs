// Publishes every change to the one online version of GBTF:
// checks the code, pushes it to GitHub (Hostinger rebuilds the server and website),
// waits for the server, then sends the update to installed phones.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { releaseId } from "./release-id.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LIVE = "https://app.gbtfinafrica.com";
// Plain characters only, because the message passes through the Windows command line.
const message = process.argv.slice(2).join(" ").replace(/[^\p{L}\p{N} ,.:;()\/+'-]/gu, " ").trim();

function fail(text) {
  console.error(`\n${text}`);
  process.exit(1);
}

function git(...args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  if (result.status !== 0) fail(result.stderr || result.stdout || `git ${args[0]} failed`);
  return result.stdout.trim();
}

function run(command, args, options = {}) {
  const windows = process.platform === "win32";
  const quoted = windows ? args.map((arg) => `"${arg.replace(/"/g, "'")}"`) : args;
  const result = spawnSync(command, quoted, { cwd: root, stdio: "inherit", shell: windows, ...options });
  if (result.status !== 0) fail(`Stopped because "${command} ${args.join(" ")}" failed.`);
}

async function liveRelease() {
  try {
    const response = await fetch(`${LIVE}/health?t=${Date.now()}`, { signal: AbortSignal.timeout(20_000) });
    return response.ok ? ((await response.json()).release ?? "") : "";
  } catch {
    return "";
  }
}

if (!message) fail('Describe the change, for example: npm run deploy -- "Add a totals report"');
if (git("rev-parse", "--abbrev-ref", "HEAD") !== "main") fail("Switch to the main branch before publishing.");

git("fetch", "origin", "main");
if (git("rev-list", "--count", "HEAD..origin/main") !== "0") fail("GitHub has newer changes. Run git pull first.");

console.log("Checking the code...");
run("npm", ["--prefix", "server", "run", "typecheck"]);
run("npm", ["--prefix", "server", "test"]);
run("npx", ["tsc", "--noEmit"]);

git("add", "-A");
const staged = git("diff", "--cached", "--name-only").split("\n").filter(Boolean);
const secret = staged.filter((name) => /(^|\/)\.env($|\.)|\.(jks|pem|p12|keystore)$/.test(name) && !name.endsWith(".example"));
if (secret.length) {
  git("reset", "-q");
  fail(`These files may hold secrets and were not published: ${secret.join(", ")}`);
}
if (staged.length) git("commit", "-q", "-m", message);

console.log("Sending changes to GitHub...");
git("push", "origin", "main");

const wanted = releaseId();
console.log(`Waiting for ${LIVE} to rebuild...`);
const deadline = Date.now() + 25 * 60_000;
while ((await liveRelease()) !== wanted) {
  if (Date.now() > deadline) fail("The online server did not update within 25 minutes. Check the build log in Hostinger. Phones were not updated.");
  await new Promise((resolve) => setTimeout(resolve, 20_000));
}
console.log("The website, admin portal, and server are updated.");

console.log("Sending the update to phones...");
const env = { ...process.env, EXPO_PUBLIC_API_URL: LIVE };
delete env.CI;
run("eas", ["update", "--channel", "preview", "--message", message, "--non-interactive"], { env });
console.log("\nPublished. Installed apps update the next time they are opened.");
