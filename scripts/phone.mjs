// Opens the app on a phone using the online server.
//   npm run phone            restarts the installed app on a USB-connected Android phone so it picks up updates
//   npm run phone -- expo    starts an Expo session for USB or Wi-Fi (scan the QR code in Expo Go)
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LIVE = "https://app.gbtfinafrica.com";
const windows = process.platform === "win32";
const sdkAdb = path.join(process.env.ANDROID_HOME || path.join(process.env.LOCALAPPDATA || "", "Android", "Sdk"), "platform-tools", windows ? "adb.exe" : "adb");
const adbPath = fs.existsSync(sdkAdb) ? sdkAdb : "adb";
const adb = (...args) => spawnSync(adbPath, args, { encoding: "utf8" });
const connected = (adb("devices").stdout || "").split(/\r?\n/).some((line) => /\tdevice$/.test(line));
const installed = connected && (adb("shell", "pm", "path", "com.gbtf.app").stdout || "").includes("package:");

if (installed && !process.argv.includes("expo")) {
  adb("shell", "am", "force-stop", "com.gbtf.app");
  adb("shell", "monkey", "-p", "com.gbtf.app", "-c", "android.intent.category.LAUNCHER", "1");
  console.log("Opened the GBTF app on the connected phone.");
  process.exit(0);
}

const port = "8081";
const env = { ...process.env, EXPO_PUBLIC_API_URL: LIVE };
delete env.CI;
const expo = spawn("npx", ["expo", "start", "--go", "--lan", "--port", port], { cwd: root, env, stdio: "inherit", shell: windows });
expo.on("exit", (code) => process.exit(code ?? 0));

if (connected) {
  adb("reverse", `tcp:${port}`, `tcp:${port}`);
  for (let i = 0; i < 60; i++) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    const up = await fetch(`http://127.0.0.1:${port}/status`).then((r) => r.ok, () => false);
    if (!up) continue;
    adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", `exp://127.0.0.1:${port}`, "host.exp.exponent");
    break;
  }
}
