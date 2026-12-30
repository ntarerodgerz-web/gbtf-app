import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { faithBody, faithVersion, officialContracts } from "./officialDocuments.js";
import { ensureCmsDefaults } from "../src/lib/cms.js";

const prisma = new PrismaClient();

const roles = [
  { code: "super_administrator", name: "Super Administrator" },
  { code: "africa_director", name: "Africa Director" },
  { code: "regional_director", name: "Regional Director" },
  { code: "national_coordinator", name: "National Coordinator" },
  { code: "gbtf_trainer", name: "GBTF Trainer" },
  { code: "church_planter", name: "Church Planter" },
  { code: "financial_manager", name: "Financial Manager" },
  { code: "general_user", name: "General User" },
];

const permissions = [
  "platform.manage",
  "users.manage",
  "roles.manage",
  "countries.manage",
  "reports.submit",
  "reports.review",
  "reports.view_scope",
  "travel.submit",
  "travel.review",
  "beneficiaries.submit",
  "contracts.sign",
  "contracts.view",
  "resources.view",
  "integrations.manage",
  "audit.view",
  "admin.modify",
  "admin.data",
  "posts.create",
  "posts.approve",
  "payments.initiate",
];

const rolePermissions: Record<string, string[]> = {
  super_administrator: permissions,
  africa_director: ["reports.submit", "reports.review", "reports.view_scope", "contracts.sign", "contracts.view", "resources.view"],
  regional_director: ["reports.submit", "reports.review", "reports.view_scope", "contracts.sign", "contracts.view", "resources.view"],
  national_coordinator: ["reports.submit", "reports.review", "reports.view_scope", "contracts.sign", "contracts.view", "resources.view", "beneficiaries.submit"],
  gbtf_trainer: ["reports.submit", "travel.submit", "contracts.sign", "resources.view"],
  church_planter: ["reports.submit", "contracts.sign", "resources.view"],
  financial_manager: ["travel.review", "resources.view", "audit.view", "admin.data", "payments.initiate"],
  general_user: ["resources.view"],
};

const regions = ["East & Central Africa", "Southern Africa", "West Africa", "North Africa"];

async function main() {
  for (const permission of permissions) {
    await prisma.permission.upsert({
      where: { code: permission },
      update: { name: permission },
      create: { code: permission, name: permission },
    });
  }

  for (const role of roles) {
    const saved = await prisma.role.upsert({
      where: { code: role.code },
      update: { name: role.name },
      create: role,
    });
    const allowed = rolePermissions[role.code] ?? [];
    for (const code of allowed) {
      const permission = await prisma.permission.findUniqueOrThrow({ where: { code } });
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: saved.id, permissionId: permission.id } },
        update: {},
        create: { roleId: saved.id, permissionId: permission.id },
      });
    }
  }

  for (const name of regions) {
    await prisma.region.upsert({ where: { name }, update: {}, create: { name } });
  }

  const email = (process.env.SUPERADMIN_EMAIL ?? "admin@gbtf.local").toLowerCase();
  const password = process.env.SUPERADMIN_PASSWORD ?? "ChangeMeNow!234";
  const name = process.env.SUPERADMIN_NAME ?? "GBTF Super Administrator";
  const [firstName, ...rest] = name.split(" ");
  const passwordHash = await bcrypt.hash(password, 12);

  const user = await prisma.user.upsert({
    where: { email },
    update: { passwordHash, status: "ACTIVE" },
    create: {
      email,
      passwordHash,
      status: "ACTIVE",
      profile: { create: { firstName, lastName: rest.join(" ") || "Administrator" } },
    },
  });

  const superRole = await prisma.role.findUniqueOrThrow({ where: { code: "super_administrator" } });
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: user.id, roleId: superRole.id } },
    update: {},
    create: { userId: user.id, roleId: superRole.id },
  });

  const ownerEmail = "ntarerodgerz@gmail.com";
  const ownerPasswordHash = await bcrypt.hash("ntare2022@gmail.com", 12);
  const owner = await prisma.user.upsert({
    where: { email: ownerEmail },
    update: { passwordHash: ownerPasswordHash, status: "ACTIVE" },
    create: {
      email: ownerEmail,
      passwordHash: ownerPasswordHash,
      status: "ACTIVE",
      profile: { create: { firstName: "GBTF", lastName: "Administrator" } },
    },
  });
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: owner.id, roleId: superRole.id } },
    update: {},
    create: { userId: owner.id, roleId: superRole.id },
  });

  await prisma.statementOfFaithVersion.upsert({
    where: { version: faithVersion },
    update: { body: faithBody },
    create: { version: faithVersion, body: faithBody },
  });

  for (const contract of officialContracts) {
    const template = await prisma.contractTemplate.upsert({
      where: { kind: contract.kind },
      update: {
        title: contract.title,
        jotformFormId: contract.jotformFormId,
        commitment: contract.commitment,
        needsYear: contract.needsYear,
        needsPosition: contract.needsPosition,
        needsRepresentative: contract.needsRepresentative,
        needsAcknowledgment: contract.needsAcknowledgment,
      },
      create: {
        kind: contract.kind,
        title: contract.title,
        jotformFormId: contract.jotformFormId,
        commitment: contract.commitment,
        needsYear: contract.needsYear,
        needsPosition: contract.needsPosition,
        needsRepresentative: contract.needsRepresentative,
        needsAcknowledgment: contract.needsAcknowledgment,
      },
    });
    await prisma.contractVersion.upsert({
      where: { templateId_version: { templateId: template.id, version: "1" } },
      update: { body: contract.body },
      create: { templateId: template.id, version: "1", body: contract.body },
    });
  }

  await prisma.integrationConnection.upsert({
    where: { provider: "jotform" },
    update: {},
    create: { provider: "jotform", enabled: false },
  });

  await ensureCmsDefaults();

  console.log(`Seeded roles, permissions, regions, and super admin ${email}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
