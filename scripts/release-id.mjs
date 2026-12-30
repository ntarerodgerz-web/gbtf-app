// Fingerprint of the code the online server runs, so a release can tell when the server has it.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const folders = ["server/src", "server/admin", "server/prisma", "app", "src"];

function files(dir) {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((item) => {
    const name = `${dir}/${item.name}`;
    return item.isDirectory() ? files(name) : [name];
  });
}

export function releaseId() {
  const hash = createHash("sha256");
  for (const name of folders.flatMap(files).sort()) {
    // Line endings differ between Windows and the server.
    hash.update(name).update("\0").update(fs.readFileSync(path.join(root, name), "utf8").replace(/\r\n/g, "\n")).update("\0");
  }
  return hash.digest("hex").slice(0, 16);
}

if (process.argv[2] === "--write") fs.writeFileSync(path.join(root, "server/dist/release.txt"), releaseId());
