import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const cleared = await prisma.translationRecord.deleteMany({ where: { targetLang: "pt" } });
console.log(`Portuguese translation cache cleared: ${cleared.count}`);
await prisma.$disconnect();
