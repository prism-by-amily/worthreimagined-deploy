import { config } from "dotenv";
import { defineConfig } from "prisma/config";

config({ path: [".env.local", ".env"], quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Neon deploy supplies DATABASE_URL_UNPOOLED; retain the original alias.
  datasource: { url: process.env.DATABASE_URL_UNPOOLED ?? process.env.DIRECT_URL ?? "" },
});
