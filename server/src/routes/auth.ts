import { Router } from "express";
import { z } from "zod";
import { login, logout, refresh, register } from "../services/auth.js";

export const authRouter = Router();

authRouter.post("/register", async (req, res, next) => {
  try {
    const body = z
      .object({
        email: z.string().email(),
        password: z.string().min(8),
        firstName: z.string().trim().min(1).max(80),
        lastName: z.string().trim().min(1).max(80),
        phone: z.string().trim().max(40).optional(),
      })
      .parse(req.body);
    const result = await register(body, {
      userAgent: req.headers["user-agent"],
      ipAddress: req.ip,
    });
    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
});

authRouter.post("/login", async (req, res, next) => {
  try {
    const body = z.object({ email: z.string().email(), password: z.string().min(8) }).parse(req.body);
    const result = await login(body.email, body.password, {
      userAgent: req.headers["user-agent"],
      ipAddress: req.ip,
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

authRouter.post("/refresh", async (req, res, next) => {
  try {
    const body = z.object({ refreshToken: z.string().min(20) }).parse(req.body);
    res.json(await refresh(body.refreshToken));
  } catch (error) {
    next(error);
  }
});

authRouter.post("/logout", async (req, res, next) => {
  try {
    const body = z.object({ refreshToken: z.string().min(20) }).parse(req.body);
    await logout(body.refreshToken);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});
