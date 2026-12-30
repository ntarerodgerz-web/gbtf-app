import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { config } from "../config.js";

export type AccessClaims = {
  sub: string;
  email: string;
  roles: string[];
  permissions: string[];
};

export function signAccessToken(claims: AccessClaims): string {
  return jwt.sign(claims, config.jwtAccessSecret, { expiresIn: config.accessTokenTtlSeconds });
}

export function verifyAccessToken(token: string): AccessClaims {
  return jwt.verify(token, config.jwtAccessSecret) as AccessClaims;
}

export function createRefreshToken(): string {
  return crypto.randomBytes(48).toString("hex");
}

export function hashToken(token: string): string {
  return crypto.createHmac("sha256", config.jwtRefreshSecret).update(token).digest("hex");
}
