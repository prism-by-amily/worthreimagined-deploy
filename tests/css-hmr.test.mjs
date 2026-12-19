import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import nextConfig from "../next.config.ts";

const require = createRequire(import.meta.url);
const transform = require("../scripts/loaders/safe-css-hmr.cjs");
const helperPath = require.resolve("next/dist/compiled/mini-css-extract-plugin/hmr/hotModuleReplacement.js");
const original = readFileSync(helperPath, "utf8");

// Run the installed helper and the patched helper against the same stylesheet
// lifecycle. Only the browser APIs this helper uses are represented here.
function stylesheetUpdate(source) {
  const pending = [];
  const links = [];
  const parent = {
    appendChild(link) { link.parentNode = parent; links.push(link); },
    insertBefore(link) { parent.appendChild(link); },
    removeChild(link) {
      assert.equal(link.parentNode, parent);
      link.parentNode = null;
      links.splice(links.indexOf(link), 1);
    },
  };
  function link(href) {
    return { href, parentNode: null, nextSibling: null, events: {},
      cloneNode() { return link(this.href); },
      addEventListener(type, handler) { this.events[type] = handler; },
      remove() { this.parentNode?.removeChild(this); },
    };
  }
  const old = link("http://localhost:3000/_next/static/css/app/stock.css");
  parent.appendChild(old);
  const fixtureModule = { exports: {} };
  runInNewContext(source, {
    module: fixtureModule, __dirname: "/css-hmr-test", document: { currentScript: { src: "http://localhost:3000/_next/static/chunks/stock.js" }, querySelectorAll: () => [...links] },
    setTimeout(handler) { pending.push(handler); return pending.length; }, clearTimeout() {}, console: { log() {} },
  });
  fixtureModule.exports("stock", { locals: true })();
  pending.shift()();
  assert.equal(links.length, 2);
  return { old, replacement: links[1], parent, links };
}

test("reproduces the installed CSS HMR crash when the old link was detached", () => {
  const { old, parent, replacement } = stylesheetUpdate(original);
  parent.removeChild(old);
  assert.throws(() => replacement.events.load(), /Cannot read properties of null.*removeChild/);
});

test("patched cleanup tolerates detached links for both load and error events", () => {
  const patched = transform(original);
  assert.notEqual(patched, original, "Review this workaround when Next's bundled helper changes.");
  assert.equal((patched.match(/\be\.remove\(\)/g) ?? []).length, 2);
  for (const event of ["load", "error"]) {
    const { old, parent, replacement, links } = stylesheetUpdate(patched);
    parent.removeChild(old);
    assert.doesNotThrow(() => replacement.events[event]());
    assert.doesNotThrow(() => replacement.events[event]());
    assert.equal(replacement.isLoaded, true);
    assert.deepEqual(links, [replacement]);
  }
});

test("ordinary stylesheet replacement still removes the old link", () => {
  const { old, replacement, links } = stylesheetUpdate(transform(original));
  replacement.events.load();
  assert.equal(old.parentNode, null);
  assert.deepEqual(links, [replacement]);
});

test("the workaround applies only to the CSS HMR helper in client development", () => {
  for (const options of [{ dev: true, isServer: false }, { dev: true, isServer: true }, { dev: false, isServer: false }]) {
    const config = { module: { rules: [] } };
    assert.equal(nextConfig.webpack(config, options), config);
    assert.equal(config.module.rules.length, options.dev && !options.isServer ? 1 : 0);
    if (config.module.rules.length) {
      assert(config.module.rules[0].test.test(helperPath));
      assert(!config.module.rules[0].test.test("/app/src/components/stock/ingredient-picker.tsx"));
    }
  }
});
