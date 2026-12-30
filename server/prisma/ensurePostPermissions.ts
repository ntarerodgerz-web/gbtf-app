import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  for (const code of ["posts.create", "posts.approve"]) {
    await prisma.permission.upsert({
      where: { code },
      update: { name: code },
      create: { code, name: code },
    });
  }
  const approve = await prisma.permission.findUniqueOrThrow({ where: { code: "posts.approve" } });
  const superRole = await prisma.role.findUniqueOrThrow({ where: { code: "super_administrator" } });
  await prisma.rolePermission.upsert({
    where: { roleId_permissionId: { roleId: superRole.id, permissionId: approve.id } },
    update: {},
    create: { roleId: superRole.id, permissionId: approve.id },
  });
  const cleared = await prisma.translationRecord.deleteMany({ where: { targetLang: "pt" } });
  console.log(`Portuguese translation cache cleared: ${cleared.count}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
