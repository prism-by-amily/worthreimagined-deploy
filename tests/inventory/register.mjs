import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

// The app uses Next's @/ alias and extensionless TypeScript imports. Keep this
// resolver limited to project files so package exports retain native resolution.
registerHooks({
  resolve(specifier, context, nextResolve) {
    // Next's bundler accepts these extensionless subpaths; native Node ESM does not.
    if (["next/headers", "next/server", "next/navigation"].includes(specifier)) return nextResolve(`${specifier}.js`, context);
    let candidate;
    if (specifier.startsWith("@/")) candidate = join(root, "src", specifier.slice(2));
    else if (/^\.{1,2}\//.test(specifier) && context.parentURL?.startsWith(pathToFileURL(root + "/").href) && !context.parentURL.includes("/node_modules/")) candidate = fileURLToPath(new URL(specifier, context.parentURL));
    if (candidate && !extname(candidate)) {
      for (const suffix of [".ts", ".tsx", ".js", ".mjs"]) {
        if (existsSync(candidate + suffix)) return nextResolve(pathToFileURL(candidate + suffix).href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});
