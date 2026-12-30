import { Prisma } from "@prisma/client";
import { prisma } from "./prisma.js";

export async function writeAudit(input: {
  userId?: string;
  action: string;
  entity?: string;
  entityId?: string;
  details?: Prisma.InputJsonValue;
}) {
  await prisma.auditLog.create({
    data: {
      userId: input.userId,
      action: input.action,
      entity: input.entity,
      entityId: input.entityId,
      details: input.details,
    },
  });
}
