import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const parameterised = "so values are sent as parameters, never pasted into the SQL text.";

// Raw SQL must keep values out of the query text. Prisma's tagged forms
// ($queryRaw`…`, Prisma.sql`…`) send every ${value} as a bound parameter; the
// Unsafe variants, Prisma.raw and $queryRaw(`…`) called with a plain string do
// not. tests/auth/sql-safety.test.mjs checks that these stay errors.
export const sqlSafety = {
  files: ["**/*.{ts,tsx,js,jsx,mjs,cjs}"],
  rules: {
    "no-restricted-syntax": ["error",
      {
        selector: "MemberExpression[property.name=/^\\$(queryRawUnsafe|executeRawUnsafe)$/], MemberExpression[property.value=/^\\$(queryRawUnsafe|executeRawUnsafe)$/]",
        message: `Unsafe raw SQL is not allowed. Use $queryRaw\`…\` or Prisma.sql\`…\`, ${parameterised}`,
      },
      {
        selector: "CallExpression[callee.object.name='Prisma'][callee.property.name='raw']",
        message: `Prisma.raw inserts text into SQL unescaped. Use Prisma.sql\`…\` with \${value}, ${parameterised}`,
      },
      {
        selector: "CallExpression[callee.property.name=/^\\$(queryRaw|executeRaw)$/]:not([arguments.0.type='TaggedTemplateExpression'][arguments.0.tag.object.name='Prisma'][arguments.0.tag.property.name='sql'])",
        message: `Call $queryRaw/$executeRaw as a tagged template ($queryRaw\`…\`) or pass Prisma.sql\`…\`, ${parameterised}`,
      },
    ],
  },
};

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  sqlSafety,
  globalIgnores([".next/**", ".next-inventory/**", ".cache/**", "src/generated/**", "next-env.d.ts"]),
]);
