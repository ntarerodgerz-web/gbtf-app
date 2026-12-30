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

// Short-lived links let image views load private report photos without an authorization header.
export function signFileLink(path: string, ttlSeconds = 3600) {
  const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
  const signature = crypto.createHmac("sha256", config.jwtAccessSecret).update(`file|${path}|${expires}`).digest("hex");
  return `${path}?expires=${expires}&sig=${signature}`;
}

export function validFileLink(path: string, expires: unknown, signature: unknown) {
  const until = Number(expires);
  if (!Number.isFinite(until) || until < Date.now() / 1000 || typeof signature !== "string") return false;
  const expected = Buffer.from(crypto.createHmac("sha256", config.jwtAccessSecret).update(`file|${path}|${until}`).digest("hex"));
  const given = Buffer.from(signature);
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

export function createRefreshToken(): string {
  return crypto.randomBytes(48).toString("hex");
}

export function hashToken(token: string): string {
  return crypto.createHmac("sha256", config.jwtRefreshSecret).update(token).digest("hex");
}
