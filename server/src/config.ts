import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) {
    throw new Error(`Missing environment variable ${name}`);
  }
  return value;
}

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function resolveStorageDir() {
  const configured = process.env.FILE_STORAGE_DIR ?? "./storage";
  return path.isAbsolute(configured) ? configured : path.resolve(serverRoot, configured);
}

export const config = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: required("DATABASE_URL", "postgresql://gbtf:gbtf_dev_password@localhost:5432/gbtf?schema=public"),
  jwtAccessSecret: required("JWT_ACCESS_SECRET", "dev-access-secret-change-me-please-32chars"),
  jwtRefreshSecret: required("JWT_REFRESH_SECRET", "dev-refresh-secret-change-me-please-32chars"),
  accessTokenTtlSeconds: Number(process.env.ACCESS_TOKEN_TTL_SECONDS ?? 900),
  refreshTokenTtlSeconds: Number(process.env.REFRESH_TOKEN_TTL_SECONDS ?? 2592000),
  corsOrigin: process.env.CORS_ORIGIN ?? "*",
  jotformApiKey: process.env.JOTFORM_API_KEY ?? "",
  jotformSyncEnabled: process.env.JOTFORM_SYNC_ENABLED === "true",
  fileStorageDir: resolveStorageDir(),
  translationProvider: process.env.TRANSLATION_PROVIDER ?? "",
  translationApiKey: process.env.TRANSLATION_API_KEY ?? "",
  translationApiUrl: process.env.TRANSLATION_API_URL ?? "",
  smtpHost: process.env.SMTP_HOST ?? "",
  smtpPort: Number(process.env.SMTP_PORT ?? 587),
  smtpSecure: process.env.SMTP_SECURE === "true",
  smtpUser: process.env.SMTP_USER ?? "",
  smtpPass: process.env.SMTP_PASS ?? "",
  smtpFrom: process.env.SMTP_FROM ?? "",
  expoAccessToken: process.env.EXPO_ACCESS_TOKEN ?? "",
  appPublicUrl: process.env.APP_PUBLIC_URL ?? "https://app.gbtfinafrica.com",
};
