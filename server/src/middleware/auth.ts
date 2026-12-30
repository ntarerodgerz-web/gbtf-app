import type { NextFunction, Request, Response } from "express";
import { AppError } from "../lib/errors.js";
import { verifyAccessToken, type AccessClaims } from "../lib/tokens.js";

export type AuthedRequest = Request & { auth?: AccessClaims };

export function requireAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    next(new AppError(401, "UNAUTHENTICATED", "Sign in is required."));
    return;
  }
  try {
    req.auth = verifyAccessToken(header.slice(7));
    next();
  } catch {
    next(new AppError(401, "UNAUTHENTICATED", "Your session has expired. Sign in again."));
  }
}

export function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    next();
    return;
  }
  try {
    req.auth = verifyAccessToken(header.slice(7));
  } catch {
    req.auth = undefined;
  }
  next();
}

export function requirePermission(permission: string) {
  return (req: AuthedRequest, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      next(new AppError(401, "UNAUTHENTICATED", "Sign in is required."));
      return;
    }
    if (req.auth.roles.includes("super_administrator") || req.auth.permissions.includes(permission)) {
      next();
      return;
    }
    next(new AppError(403, "FORBIDDEN", "You do not have permission to do that."));
  };
}
