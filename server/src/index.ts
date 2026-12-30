import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";
import { config } from "./config.js";
import { ensureCmsDefaults } from "./lib/cms.js";

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

if (config.nodeEnv === "production") {
  const prismaBin = path.join(
    serverRoot,
    "node_modules",
    ".bin",
    process.platform === "win32" ? "prisma.cmd" : "prisma",
  );
  execFileSync(prismaBin, ["migrate", "deploy"], {
    cwd: serverRoot,
    stdio: "inherit",
  });
}

const app = createApp();

ensureCmsDefaults()
  .catch((error) => {
    console.error("Could not prepare public language defaults", error);
  })
  .finally(() => {
    app.listen(config.port, "0.0.0.0", () => {
      console.log(`GBTF API listening on port ${config.port}`);
    });
  });
