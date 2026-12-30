const fs = require("fs");
const path = require("path");

const required = [
  "GBTF_UPLOAD_STORE_FILE",
  "GBTF_UPLOAD_STORE_PASSWORD",
  "GBTF_UPLOAD_KEY_ALIAS",
  "GBTF_UPLOAD_KEY_PASSWORD",
];

for (const name of required) {
  if (!process.env[name]) {
    console.error(`Missing ${name}`);
    process.exit(1);
  }
}

const gradlePath = path.join("android", "app", "build.gradle");
let gradle = fs.readFileSync(gradlePath, "utf8");

if (!gradle.includes("signingConfigs")) {
  console.error("android/app/build.gradle has no signingConfigs block");
  process.exit(1);
}

if (!gradle.includes("signingConfigs.release")) {
  gradle = gradle.replace(
    /signingConfigs\s*\{\s*debug\s*\{[\s\S]*?\n        \}/,
    (block) => `${block}
        release {
            storeFile file(System.getenv("GBTF_UPLOAD_STORE_FILE"))
            storePassword System.getenv("GBTF_UPLOAD_STORE_PASSWORD")
            keyAlias System.getenv("GBTF_UPLOAD_KEY_ALIAS")
            keyPassword System.getenv("GBTF_UPLOAD_KEY_PASSWORD")
        }`
  );
}

if (!gradle.includes('signingConfig signingConfigs.release')) {
  gradle = gradle.replace(
    /(release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/,
    "$1signingConfig signingConfigs.release"
  );
}

if (!gradle.includes("signingConfigs.release") || !gradle.includes("signingConfig signingConfigs.release")) {
  console.error("Could not apply the release signing config");
  process.exit(1);
}

fs.writeFileSync(gradlePath, gradle);
console.log("Release signing is configured for this CI build");
