import { config } from "dotenv";
import { spawn } from "node:child_process";

config({ path: [".env.local", ".env"], quiet: true });
const branchId = "br-morning-hill-bjwktts6";
const host = "ep-green-thunder-bjldsnmq.c-3.eu-west-2.aws.neon.tech";
if (Date.now() >= Date.parse("2026-12-18T18:00:00Z")) throw new Error("Create a fresh isolated test branch; this branch has expired.");
const url = new URL(process.env.DATABASE_URL);
url.hostname = host;
const direct = url.toString();
url.hostname = host.replace(".c-", "-pooler.c-");
const env = { ...process.env, DATABASE_URL: url.toString(), DATABASE_URL_UNPOOLED: direct, DIRECT_URL: direct, WORTH_EXPIRY_TEST_BRANCH: branchId, WORTH_INVENTORY_DEV: "1", WORTH_APP_URL: "http://localhost:3210" };
const action = process.argv[2];
const args = action === "migrate" ? ["node_modules/prisma/build/index.js", "migrate", "deploy"]
  : action === "test" ? ["--conditions=react-server", "--experimental-transform-types", "--import", "./tests/inventory/register.mjs", "scripts/test-redistribution.ts"]
  : action === "dev" ? ["node_modules/next/dist/bin/next", "dev", "--webpack", "--hostname", "127.0.0.1", "--port", "3210"] : null;
if (!args) throw new Error("Choose migrate, test or dev.");
console.log(`Redistribution test branch: ${branchId}`);
const child = spawn(process.execPath, args, { env, stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => { process.exitCode = code ?? 1; });
child.on("error", (error) => { console.error(error.message); process.exitCode = 1; });
