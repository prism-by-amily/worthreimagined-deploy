import assert from "node:assert/strict";
import { test } from "node:test";
import nextConfig from "../../next.config.ts";

test("every route sends the baseline security headers", async () => {
  const rules = await nextConfig.headers();
  const all = rules.find((rule) => rule.source === "/:path*");
  assert.ok(all, "a /:path* header rule must exist");
  const headers = Object.fromEntries(all.headers.map(({ key, value }) => [key.toLowerCase(), value]));

  assert.match(headers["strict-transport-security"], /max-age=(\d+)/);
  assert.ok(Number(/max-age=(\d+)/.exec(headers["strict-transport-security"])[1]) >= 31536000);
  assert.match(headers["strict-transport-security"], /includeSubDomains/);
  assert.equal(headers["x-content-type-options"], "nosniff");
  assert.equal(headers["x-frame-options"], "DENY");
  assert.equal(headers["referrer-policy"], "strict-origin-when-cross-origin");
  assert.equal(headers["cross-origin-opener-policy"], "same-origin");
  for (const feature of ["camera", "microphone", "geolocation", "payment"]) {
    assert.match(headers["permissions-policy"], new RegExp(`${feature}=\\(\\)`));
  }
  for (const directive of ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'"]) {
    assert.ok(headers["content-security-policy"].includes(directive), `CSP must include ${directive}`);
  }
  assert.equal(nextConfig.poweredByHeader, false);
});

test("the service worker is never cached and keeps its script-only policy", async () => {
  const rules = await nextConfig.headers();
  const sw = rules.find((rule) => rule.source === "/sw.js");
  const headers = Object.fromEntries(sw.headers.map(({ key, value }) => [key.toLowerCase(), value]));
  assert.match(headers["cache-control"], /no-store/);
  assert.match(headers["content-security-policy"], /script-src 'self'/);
});
