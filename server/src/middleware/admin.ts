import type { NextFunction, Response } from "express";
import { AppError } from "../lib/errors.js";
import type { AuthedRequest } from "./auth.js";

export function requireAdmin(req: AuthedRequest, _res: Response, next: NextFunction) {
  if (!req.auth) {
    next(new AppError(401, "UNAUTHENTICATED", "Sign in is required."));
    return;
  }
  if (canAccessAdmin(req.auth.roles, req.auth.permissions)) {
    next();
    return;
  }
  next(new AppError(403, "FORBIDDEN", "Administrator access is required."));
}

export function canAccessAdmin(roles: string[], permissions: string[]) {
  if (roles.includes("super_administrator")) return true;
  return permissions.some((item) =>
    ["platform.manage", "admin.modify", "admin.data", "users.manage", "reports.review", "audit.view", "posts.approve"].includes(item),
  );
}

export function requireAdminModule(module: "modify" | "data" | "users" | "reports" | "audit") {
  return (req: AuthedRequest, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      next(new AppError(401, "UNAUTHENTICATED", "Sign in is required."));
      return;
    }
    if (req.auth.roles.includes("super_administrator") || req.auth.permissions.includes("platform.manage")) {
      next();
      return;
    }
    const allowed: Record<typeof module, string[]> = {
      modify: ["admin.modify", "posts.approve"],
      data: ["admin.data", "users.manage", "reports.review", "reports.view_scope"],
      users: ["admin.data", "users.manage"],
      reports: ["admin.data", "reports.review", "reports.view_scope"],
      audit: ["audit.view"],
    };
    if (req.auth.permissions.some((item) => allowed[module].includes(item))) {
      next();
      return;
    }
    next(new AppError(403, "FORBIDDEN", "You do not have permission to open this module."));
  };
}
