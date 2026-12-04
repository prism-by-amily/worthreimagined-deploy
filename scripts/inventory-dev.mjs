// Isolated development runner. Credentials stay in child-process memory; the
// existing .env files and .neon production pointer are never overwritten.
import { config } from "dotenv";
import { spawn } from "node:child_process";

config({ path: [".env.local", ".env"], quiet: true });
const host = "ep-rough-thunder-bj6lpq2a.c-3.eu-west-2.aws.neon.tech";
const branchId = "br-weathered-tree-bj1nbvt4";
const expiresAt = "2026-12-11T18:00:00Z";
if (Date.now() >= Date.parse(expiresAt)) throw new Error("The inventory development branch has expired. Create a new isolated branch before continuing.");
function branchUrl(value, pooled) {
  if (!value) throw new Error("Existing database credentials are required.");
  const url = new URL(value);
  url.hostname = pooled ? host.replace(".c-", "-pooler.c-") : host;
  return url.toString();
}
const action = process.argv[2];
const env = {
  ...process.env,
  DATABASE_URL: branchUrl(process.env.DATABASE_URL, true),
  DATABASE_URL_UNPOOLED: branchUrl(process.env.DATABASE_URL_UNPOOLED ?? process.env.DIRECT_URL ?? process.env.DATABASE_URL, false),
  NEON_AUTH_BASE_URL: "https://ep-rough-thunder-bj6lpq2a.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth",
  NEON_BRANCH: branchId,
  WORTH_INVENTORY_TEST_BRANCH: branchId,
  ...(action === "dev" ? { WORTH_INVENTORY_DEV: "1" } : {}),
};
const commands = {
  migrate: [process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"]],
  dev: [process.execPath, ["node_modules/next/dist/bin/next", "dev", "--webpack", "--hostname", "127.0.0.1", "--port", "3200"]],
  start: [process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "3200"]],
  integration: [process.execPath, ["--experimental-transform-types", "scripts/test-inventory-integration.ts"]],
};
if (!commands[action]) throw new Error("Choose migrate, dev, start or integration.");
console.log(`Inventory development branch: ${branchId} (expires ${expiresAt})`);
const [command, args] = commands[action];
const child = spawn(command, args, { env, stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("error", (error) => { console.error(error.message); process.exitCode = 1; });
child.on("exit", (code) => { process.exitCode = code ?? 1; });
