import { config } from "dotenv";
import { spawnSync } from "node:child_process";
config({ path: [".env.local", ".env"], quiet: true });
// Shares the synthetic, schema-only stock-engine branch: no customer data.
const branchId = "br-cold-star-bjor2qkc";
const host = "ep-curly-cherry-bje2gs7w.c-3.eu-west-2.aws.neon.tech";
if (Date.now() >= Date.parse("2026-12-23T18:00:00Z")) throw new Error("The synthetic test branch expired. Provision a new schema-only branch and update this guard.");
const url = new URL(process.env.DATABASE_URL);
url.hostname = host;
const direct = url.toString();
url.hostname = host.replace(".c-", "-pooler.c-");
const env = { ...process.env, DATABASE_URL: url.toString(), DATABASE_URL_UNPOOLED: direct, DIRECT_URL: direct, NEON_AUTH_BASE_URL: "https://ep-curly-cherry-bje2gs7w.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth", WORTH_ACCOUNT_TEST_BRANCH: branchId, WORTH_INVENTORY_DEV: "1", WORTH_APP_URL: "http://localhost:3230" };
const run = (args) => { const result = spawnSync(process.execPath, args, { env, stdio: "inherit" }); if (result.status !== 0) process.exit(result.status ?? 1); };
const action = process.argv[2];
console.log(`Account types test branch: ${branchId}`);
if (action === "migrate") run(["node_modules/prisma/build/index.js", "migrate", "deploy"]);
else if (action === "test") run(["--conditions=react-server", "--experimental-transform-types", "--import", "./tests/inventory/register.mjs", "scripts/test-account-types.ts"]);
else if (action === "dev") run(["node_modules/next/dist/bin/next", "dev", "--webpack", "--hostname", "127.0.0.1", "--port", "3230"]);
else throw new Error("Choose migrate, test or dev.");
