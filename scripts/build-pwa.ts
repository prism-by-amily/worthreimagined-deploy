import { readFileSync, writeFileSync } from "node:fs";
import ts from "typescript";

// Browsers execute JavaScript; keep the authored worker in TypeScript.
const source = new URL("../src/pwa/service-worker.ts", import.meta.url);
const output = ts.transpileModule(readFileSync(source, "utf8"), {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None },
});
writeFileSync(new URL("../public/sw.js", import.meta.url), output.outputText);
