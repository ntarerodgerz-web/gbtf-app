import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";
import { config } from "./config.js";
import { ensureCmsDefaults } from "./lib/cms.js";
import { repairImportedJotformRecords } from "./lib/jotformMap.js";
import { storedSubmissions } from "./lib/jotformStore.js";
import { ensurePublicMedia } from "./lib/publicMedia.js";

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

if (config.nodeEnv === "production") {
  const prismaCli = path.join(serverRoot, "node_modules", "prisma", "build", "index.js");
  try {
    execFileSync(process.execPath, [prismaCli, "migrate", "deploy"], {
      cwd: serverRoot,
      encoding: "utf8",
      env: process.env,
    });
  } catch (error) {
    const failed = error as { stdout?: string; stderr?: string; message?: string };
    console.error("Prisma migrate deploy failed", failed.stderr || failed.stdout || failed.message);
    throw error;
  }
}

const app = createApp();

Promise.all([
  ensureCmsDefaults().catch((error) => {
    console.error("Could not prepare public language defaults", error);
  }),
  ensurePublicMedia().catch((error) => {
    console.error("Could not restore public media files", error);
  }),
]).finally(() => {
  app.listen(config.port, "0.0.0.0", () => {
    console.log(`GBTF API listening on port ${config.port}`);
    repairImportedJotformRecords()
      .then(() => storedSubmissions())
      .catch((error) => {
        console.error("Could not prepare imported Jotform records", error);
      });
  });
});
