import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/errors.js";
import { createRefreshToken, hashToken, signAccessToken } from "../lib/tokens.js";
import { config } from "../config.js";

async function loadAuthContext(userId: string) {
  const user = await prisma.user.findFirst({
    where: { id: userId, deletedAt: null },
    include: {
      profile: { include: { country: true, region: true } },
      roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
      permissions: { include: { permission: true } },
      countryAssignments: { include: { country: true } },
      regionAssignments: { include: { region: true } },
    },
  });
  if (!user || user.status !== "ACTIVE") {
    throw new AppError(401, "UNAUTHENTICATED", "This account is not active.");
  }
  const roles = user.roles.map((item) => item.role.code);
  const permissions = [
    ...new Set([
      ...user.roles.flatMap((item) => item.role.permissions.map((rp) => rp.permission.code)),
      ...user.permissions.map((item) => item.permission.code),
    ]),
  ];
  return { user, roles, permissions };
}

export async function register(
  input: { email: string; password: string; firstName: string; lastName: string; phone?: string },
  meta: { userAgent?: string; ipAddress?: string },
) {
  const email = input.email.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw new AppError(409, "CONFLICT", "An account with that email already exists.");
  const role = await prisma.role.findUnique({ where: { code: "general_user" } });
  if (!role) throw new AppError(500, "SERVER_ERROR", "The general user role is not configured.");
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: await bcrypt.hash(input.password, 12),
      status: "ACTIVE",
      profile: {
        create: {
          firstName: input.firstName,
          lastName: input.lastName,
          phone: input.phone,
        },
      },
      roles: { create: { roleId: role.id } },
    },
  });
  await prisma.auditLog.create({ data: { userId: user.id, action: "auth.register" } });
  return login(email, input.password, meta);
}

export async function login(email: string, password: string, meta: { userAgent?: string; ipAddress?: string }) {
  const user = await prisma.user.findFirst({ where: { email: email.toLowerCase(), deletedAt: null } });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
  }
  const context = await loadAuthContext(user.id);
  const refreshToken = createRefreshToken();
  await prisma.userSession.create({
    data: {
      userId: user.id,
      refreshTokenHash: hashToken(refreshToken),
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
      expiresAt: new Date(Date.now() + config.refreshTokenTtlSeconds * 1000),
    },
  });
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await prisma.auditLog.create({ data: { userId: user.id, action: "auth.login" } });
  return {
    accessToken: signAccessToken({
      sub: user.id,
      email: user.email,
      roles: context.roles,
      permissions: context.permissions,
    }),
    refreshToken,
    user: serializeUser(context),
  };
}

export async function refresh(refreshToken: string) {
  const session = await prisma.userSession.findFirst({
    where: {
      refreshTokenHash: hashToken(refreshToken),
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
  });
  if (!session) {
    throw new AppError(401, "UNAUTHENTICATED", "Your session has expired. Sign in again.");
  }
  const context = await loadAuthContext(session.userId);
  return {
    accessToken: signAccessToken({
      sub: context.user.id,
      email: context.user.email,
      roles: context.roles,
      permissions: context.permissions,
    }),
    user: serializeUser(context),
  };
}

export async function logout(refreshToken: string) {
  await prisma.userSession.updateMany({
    where: { refreshTokenHash: hashToken(refreshToken), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function getMe(userId: string) {
  return serializeUser(await loadAuthContext(userId));
}

function serializeUser(context: Awaited<ReturnType<typeof loadAuthContext>>) {
  return {
    id: context.user.id,
    email: context.user.email,
    status: context.user.status,
    preferredLanguage: context.user.preferredLanguage,
    roles: context.roles,
    permissions: context.permissions,
    profile: context.user.profile
      ? {
          firstName: context.user.profile.firstName,
          lastName: context.user.profile.lastName,
          phone: context.user.profile.phone,
          countryName: context.user.profile.country?.name ?? context.user.countryAssignments[0]?.country.name ?? null,
          regionName: context.user.profile.region?.name ?? context.user.regionAssignments[0]?.region.name ?? null,
        }
      : null,
    countryIds: context.user.countryAssignments.map((item) => item.countryId),
    regionIds: context.user.regionAssignments.map((item) => item.regionId),
    adminAccess: {
      allowed:
        context.roles.includes("super_administrator") ||
        context.permissions.some((item) =>
          ["platform.manage", "admin.modify", "admin.data", "users.manage", "reports.review", "audit.view", "posts.approve"].includes(item),
        ),
      modify:
        context.roles.includes("super_administrator") ||
        context.permissions.includes("platform.manage") ||
        context.permissions.includes("admin.modify") ||
        context.permissions.includes("posts.approve"),
      data:
        context.roles.includes("super_administrator") ||
        context.permissions.some((item) =>
          ["platform.manage", "admin.data", "users.manage", "reports.review", "reports.view_scope", "audit.view"].includes(item),
        ),
    },
  };
}
