import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import morgan from "morgan";
import { config } from "./config.js";
import { errorHandler } from "./middleware/error.js";
import { demoWorld, setDemoCheck } from "./middleware/auth.js";
import { appLinks, appTarget } from "./lib/appLinks.js";
import { demoEnabled } from "./lib/demo.js";
import { dashboardRouter } from "./routes/dashboard.js";
import { authRouter } from "./routes/auth.js";
import { catalogRouter } from "./routes/catalog.js";
import { healthRouter } from "./routes/health.js";
import { meRouter } from "./routes/me.js";
import { beneficiariesRouter } from "./routes/beneficiaries.js";
import { eventsRouter } from "./routes/events.js";
import { reportsRouter } from "./routes/reports.js";
import { trainersRouter } from "./routes/trainers.js";
import { travelRouter } from "./routes/travel.js";
import { paymentsRouter } from "./routes/payments.js";
import { contractsRouter } from "./routes/contracts.js";
import { faithRouter } from "./routes/faith.js";
import { filesRouter } from "./routes/files.js";
import { adminRouter } from "./routes/admin.js";
import { notificationsRouter } from "./routes/notifications.js";
import { pdfsRouter } from "./routes/pdfs.js";
import { integrationsRouter } from "./routes/integrations.js";
import { adminCmsRouter } from "./routes/adminCms.js";
import { adminDataRouter } from "./routes/adminData.js";
import { publicRouter } from "./routes/public.js";
import { adminI18nRouter } from "./routes/adminI18n.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: "cross-origin" },
    }),
  );
  app.use(cors({ origin: config.corsOrigin === "*" ? true : config.corsOrigin.split(","), exposedHeaders: ["Content-Disposition"] }));
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true, limit: "2mb" }));
  app.use(morgan(config.nodeEnv === "production" ? "combined" : "dev"));
  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 2000,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  app.use("/health", healthRouter);
  setDemoCheck(demoEnabled);
  app.use(demoWorld);
  app.use("/auth", authRouter);
  app.use("/dashboard", dashboardRouter);
  app.use("/me", meRouter);
  app.use("/catalog", catalogRouter);
  app.use("/public", publicRouter);
  app.use("/reports", reportsRouter);
  app.use("/travel-requests", travelRouter);
  app.use("/payments", paymentsRouter);
  app.use("/trainers", trainersRouter);
  app.use("/phone-beneficiaries", beneficiariesRouter);
  app.use("/events", eventsRouter);
  app.use("/files", filesRouter);
  app.use("/faith", faithRouter);
  app.use("/contracts", contractsRouter);
  app.use("/notifications", notificationsRouter);
  app.use("/pdfs", pdfsRouter);
  app.use("/integrations", integrationsRouter);
  app.use("/admin", adminRouter);
  app.use("/admin/cms", adminCmsRouter);
  app.use("/admin/data", adminDataRouter);
  app.use("/admin/i18n", adminI18nRouter);
  app.get("/get-app", async (req, res, next) => {
    try {
      res.set("Cache-Control", "no-store").redirect(302, appTarget(await appLinks(), req.get("user-agent") ?? ""));
    } catch (error) {
      next(error);
    }
  });
  app.use("/admin-ui", express.static(path.join(path.dirname(fileURLToPath(import.meta.url)), "../admin")));

  const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../dist");
  const webIndex = path.join(webRoot, "index.html");
  if (fs.existsSync(webIndex)) {
    app.use(express.static(webRoot));
    app.use((req, res, next) => {
      if (req.method !== "GET" && req.method !== "HEAD") {
        next();
        return;
      }
      if (req.path.startsWith("/admin-ui")) {
        next();
        return;
      }
      res.sendFile(webIndex);
    });
  }

  app.use(errorHandler);
  return app;
}
