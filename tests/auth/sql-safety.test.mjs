import assert from "node:assert/strict";
import { test } from "node:test";
import { ESLint } from "eslint";

// Lints small samples with the project's real config, so weakening the
// raw-SQL rule in eslint.config.mjs fails this test.
const eslint = new ESLint({ cwd: new URL("../..", import.meta.url).pathname });
const header = `import { Prisma } from "@/generated/prisma/client";\ndeclare const db: any; declare const email: string; declare const ids: string[];\n`;

async function sqlErrors(code) {
  const [result] = await eslint.lintText(header + code, { filePath: "src/lib/sql-sample.ts" });
  assert.equal(result.fatalErrorCount, 0, JSON.stringify(result.messages));
  return result.messages.filter(m => m.ruleId === "no-restricted-syntax");
}

test("raw SQL that pastes values into the query text is a lint error", async () => {
  const unsafe = {
    "$queryRawUnsafe": "export const a = db.$queryRawUnsafe(`SELECT * FROM users WHERE email = '${email}'`);",
    "$executeRawUnsafe": "export const a = db.$executeRawUnsafe(\"DELETE FROM users WHERE email = '\" + email + \"'\");",
    "bracket access": "export const a = db[\"$queryRawUnsafe\"](\"SELECT 1\");",
    "Prisma.raw": "export const a = db.$queryRaw(Prisma.sql`SELECT * FROM users WHERE ${Prisma.raw(`email = '${email}'`)}`);",
    "$queryRaw with a plain string": "export const a = db.$queryRaw(`SELECT * FROM users WHERE email = '${email}'`);",
    "$executeRaw with a variable": "const text = \"DELETE FROM users\"; export const a = db.$executeRaw(text);",
  };
  for (const [name, code] of Object.entries(unsafe)) {
    const errors = await sqlErrors(code);
    assert.ok(errors.length > 0, `${name} should be refused`);
    assert.ok(errors.every(e => e.severity === 2 && /parameters/.test(e.message)), `${name}: ${JSON.stringify(errors)}`);
  }
});

test("tagged raw SQL, which sends values as parameters, is allowed", async () => {
  const safe = [
    "export const a = db.$queryRaw`SELECT id FROM users WHERE lower(email) = ${email} LIMIT 1`;",
    "export const a = db.$executeRaw`DELETE FROM sessions WHERE user_id = ANY(${ids}::text[])`;",
    "export const a = db.$queryRaw(Prisma.sql`SELECT id FROM users WHERE id IN (${Prisma.join(ids)})`);",
    "const where = Prisma.sql`email = ${email}`; export const a = db.$queryRaw(Prisma.sql`SELECT id FROM users WHERE ${where}`);",
  ];
  for (const code of safe) assert.deepEqual(await sqlErrors(code), [], code);
});
