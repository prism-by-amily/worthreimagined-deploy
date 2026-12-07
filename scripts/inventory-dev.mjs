// Isolated development runner. Credentials stay in child-process memory; the
// existing .env files and .neon production pointer are never overwritten.
import { config } from "dotenv";
import { spawn } from "node:child_process";

config({ path: [".env.inventory.local", ".env.local", ".env"], quiet: true });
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
const previewHost = process.env.WORTH_INVENTORY_HOST ?? "127.0.0.1";
const previewPort = process.env.WORTH_INVENTORY_PORT ?? "3200";
const tlsKey = process.env.WORTH_INVENTORY_TLS_KEY;
const tlsCert = process.env.WORTH_INVENTORY_TLS_CERT;
if (Boolean(tlsKey) !== Boolean(tlsCert)) throw new Error("Configure both WORTH_INVENTORY_TLS_KEY and WORTH_INVENTORY_TLS_CERT.");
const tlsArgs = tlsKey && tlsCert ? ["--experimental-https", "--experimental-https-key", tlsKey, "--experimental-https-cert", tlsCert] : [];
const env = {
  ...process.env,
  DATABASE_URL: branchUrl(process.env.DATABASE_URL, true),
  DATABASE_URL_UNPOOLED: branchUrl(process.env.DATABASE_URL_UNPOOLED ?? process.env.DIRECT_URL ?? process.env.DATABASE_URL, false),
  NEON_AUTH_BASE_URL: "https://ep-rough-thunder-bj6lpq2a.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth",
  NEON_BRANCH: branchId,
  WORTH_INVENTORY_TEST_BRANCH: branchId,
  ...(action === "dev" ? { WORTH_INVENTORY_DEV: "1" } : {}),
  ...(action === "integration" && tlsCert ? {
    NODE_EXTRA_CA_CERTS: tlsCert,
    WORTH_TEST_URL: process.env.WORTH_TEST_URL ?? `https://localhost:${previewPort}`,
  } : {}),
};
const commands = {
  migrate: [process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"]],
  dev: [process.execPath, ["node_modules/next/dist/bin/next", "dev", "--webpack", "--hostname", previewHost, "--port", previewPort, ...tlsArgs]],
  start: [process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", previewHost, "--port", previewPort]],
  integration: [process.execPath, ["--experimental-transform-types", "--import", "./tests/inventory/register.mjs", "scripts/test-inventory-integration.ts"]],
};
if (!commands[action]) throw new Error("Choose migrate, dev, start or integration.");
console.log(`Inventory development branch: ${branchId} (expires ${expiresAt})`);
const [command, args] = commands[action];
const child = spawn(command, args, { env, stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("error", (error) => { console.error(error.message); process.exitCode = 1; });
child.on("exit", (code) => { process.exitCode = code ?? 1; });
