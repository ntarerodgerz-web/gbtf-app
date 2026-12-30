import type { NextFunction, Request, Response } from "express";
import { AppError } from "../lib/errors.js";
import { isDemoId, runInWorld } from "../lib/prisma.js";
import { verifyAccessToken, type AccessClaims } from "../lib/tokens.js";

export type AuthedRequest = Request & { auth?: AccessClaims };

// Demo accounts are open to anyone, so they may only use these parts of the API.
const demoRoutes = /^\/(auth|me|catalog|public|reports|dashboard|travel-requests|payments|trainers|phone-beneficiaries|events|files|faith|contracts|notifications|pdfs)(\/|$)/;

let demoCheck: () => Promise<boolean> = async () => true;
export function setDemoCheck(check: () => Promise<boolean>) {
  demoCheck = check;
}

export function demoWorld(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    next();
    return;
  }
  let claims: AccessClaims;
  try {
    claims = verifyAccessToken(header.slice(7));
  } catch {
    next();
    return;
  }
  if (!isDemoId(claims.sub)) {
    next();
    return;
  }
  if (!demoRoutes.test(req.path)) {
    next(new AppError(403, "FORBIDDEN", "This area is not available in a demo account."));
    return;
  }
  if (req.method !== "GET" && JSON.stringify(req.body ?? {}).length > 200_000) {
    next(new AppError(413, "VALIDATION_ERROR", "This submission is too large for a demo account."));
    return;
  }
  res.setHeader("X-GBTF-Demo", "1");
  if (req.path.startsWith("/auth")) {
    next();
    return;
  }
  demoCheck().then((enabled) => {
    if (!enabled) next(new AppError(401, "UNAUTHENTICATED", "Demo accounts are turned off."));
    else runInWorld(true, next);
  }, next);
}

export function proceed(req: AuthedRequest, next: NextFunction) {
  if (isDemoId(req.auth?.sub)) runInWorld(true, next);
  else next();
}

export function requireAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    next(new AppError(401, "UNAUTHENTICATED", "Sign in is required."));
    return;
  }
  try {
    req.auth = verifyAccessToken(header.slice(7));
  } catch {
    next(new AppError(401, "UNAUTHENTICATED", "Your session has expired. Sign in again."));
    return;
  }
  proceed(req, next);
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
  proceed(req, next);
}

export function hasPermission(auth: AccessClaims | undefined, permission: string) {
  return Boolean(auth && (auth.roles.includes("super_administrator") || auth.permissions.includes(permission)));
}

export function requirePermission(permission: string) {
  return (req: AuthedRequest, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      next(new AppError(401, "UNAUTHENTICATED", "Sign in is required."));
      return;
    }
    if (hasPermission(req.auth, permission)) {
      next();
      return;
    }
    next(new AppError(403, "FORBIDDEN", "You do not have permission to do that."));
  };
}
