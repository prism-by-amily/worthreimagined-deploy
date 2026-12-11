// Temporary isolated branch. Production env files and the Neon pointer stay intact.
import { config } from "dotenv";
import { spawn } from "node:child_process";

config({ path: [".env.local", ".env"], quiet: true });
const branchId = "br-morning-hill-bjwktts6";
const host = "ep-green-thunder-bjldsnmq.c-3.eu-west-2.aws.neon.tech";
const expiresAt = "2026-12-18T18:00:00Z";
if (Date.now() >= Date.parse(expiresAt)) throw new Error("The expiry-actions test branch has expired. Create a fresh isolated branch.");
const url = new URL(process.env.DATABASE_URL);
url.hostname = host.replace(".c-", "-pooler.c-");
const action = process.argv[2];
const env = { ...process.env, DATABASE_URL: url.toString(), WORTH_EXPIRY_TEST_BRANCH: branchId, WORTH_INVENTORY_DEV: "1", WORTH_APP_URL: "http://localhost:3210" };
const args = action === "test" ? ["--conditions=react-server", "--experimental-transform-types", "--import", "./tests/inventory/register.mjs", "scripts/test-expiry-actions.ts"]
  : action === "dev" ? ["node_modules/next/dist/bin/next", "dev", "--webpack", "--hostname", "127.0.0.1", "--port", "3210"] : null;
if (!args) throw new Error("Choose test or dev.");
console.log(`Expiry-actions branch: ${branchId}, expires ${expiresAt}`);
const child = spawn(process.execPath, args, { env, stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => { process.exitCode = code ?? 1; });
child.on("error", (error) => { console.error(error.message); process.exitCode = 1; });
