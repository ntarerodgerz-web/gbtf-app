import { Router } from "express";
import multer from "multer";
import { receiveWebhook, validWebhookToken } from "../lib/jotformSync.js";
import { prisma } from "../lib/prisma.js";

export const integrationsRouter = Router();

const fields = multer({ limits: { fieldSize: 1024 * 1024, fields: 40, files: 0 } }).none();

integrationsRouter.post(
  "/jotform/webhook",
  (req, res, next) => {
    if (!validWebhookToken(req.query.token)) {
      res.status(403).json({ error: { code: "FORBIDDEN", message: "This webhook address is not valid." } });
      return;
    }
    next();
  },
  fields,
  async (req, res, next) => {
    try {
      const submissionId = String(req.body?.submissionID ?? "");
      const formId = String(req.body?.formID ?? "");
      if (!/^\d{5,30}$/.test(submissionId)) {
        res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "A submission number is required." } });
        return;
      }
      const event = await prisma.webhookEvent.create({ data: { provider: "jotform", payload: { submissionID: submissionId, formID: formId } } });
      res.status(202).json({ ok: true });
      receiveWebhook(submissionId, formId)
        .then(() => prisma.webhookEvent.update({ where: { id: event.id }, data: { processed: true } }))
        .catch((error) => console.error("Could not import a Jotform webhook submission", error instanceof Error ? error.message : error));
    } catch (error) {
      next(error);
    }
  },
);
