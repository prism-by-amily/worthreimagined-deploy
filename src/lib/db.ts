import "server-only";
import { PrismaNeon } from "@prisma/adapter-neon";
import { Prisma, PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient; prismaModelNames?: string };

// Lazy construction lets the scaffold build/render without database secrets.
export function getDb(): PrismaClient {
  // New generated models need a fresh client after a development hot reload.
  const modelNames = Object.keys(Prisma.ModelName).join(",");
  if (globalForPrisma.prisma && globalForPrisma.prismaModelNames === modelNames) return globalForPrisma.prisma;
  if (globalForPrisma.prisma) void globalForPrisma.prisma.$disconnect().catch(() => {});
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required for database operations.");
  const client = new PrismaClient({
    adapter: new PrismaNeon({ connectionString }),
  });
  globalForPrisma.prisma = client;
  globalForPrisma.prismaModelNames = modelNames;
  return client;
}
