import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import "../inventory/register.mjs";

// Replace only the auth transport and database. Exercise the real guards and
// route handlers, including calls that bypass the page middleware entirely.
const state = { user: null, error: null, databaseCalls: 0 };
globalThis.__worthAuthTest = state;
registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier === "next/cache" ? "next/cache.js" : specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith("/src/lib/auth/server.ts")) return {
      format: "module", shortCircuit: true,
      source: 'export const auth = { getSession: async (options) => { if (options?.query?.disableCookieCache !== "true") throw new Error("Authoritative session required"); return ({ data: { user: globalThis.__worthAuthTest.user }, error: globalThis.__worthAuthTest.error }); } };',
    };
    if (url.endsWith("/src/lib/db.ts")) return {
      format: "module", shortCircuit: true,
      source: 'export function getDb() { globalThis.__worthAuthTest.databaseCalls++; throw new Error("Database access before authorization"); }',
    };
    return nextLoad(url, context);
  },
});
const { verifiedUser } = await import("../../src/lib/organisations.ts");
const { requireInventoryUser } = await import("../../src/lib/inventory/context.ts");
const { getContainer } = await import("../../src/lib/inventory/containers.ts");
const { getDashboardSummary } = await import("../../src/lib/dashboard/summary.ts");
const user = { id: "verification-test", email: "verification@example.invalid", name: "Verification test", emailVerified: false };
const endpoints = [
  "stock/movements", "stock/balances", "stock/options", "stock/reconciliations",
  "stock/reconciliations/[id]", "stock/consumption", "stock/usage", "stock/outlook", "stock/surplus", "stock/policies", "stock/count-plan",
  "organisations", "organisations/[id]", "active-location", "restaurant-locations",
  "products", "suppliers", "suppliers/[id]", "suppliers/[id]/changes", "expected-deliveries", "expected-deliveries/[id]", "storage-locations", "stock-registrations", "stock-imports",
  "expiry-actions/[id]", "redistribution/candidates", "redistribution/offers",
  "redistribution/offers/[id]", "redistribution/offers/[id]/cancel", "redistribution/offers/[id]/restore",
  "inventory/containers/[id]", "inventory/batches/[id]", "inventory/overview",
  "products/[id]/opening-rule", "products/[id]/allergens", "team", "team/[id]", "notifications",
  "account", "account/password", "restaurant-locations/[id]/address",
];
for (const endpoint of endpoints) {
  const route = await import(`../../src/app/api/${endpoint}/route.ts`);
  for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
    if (!route[method]) continue;
    test(`unverified direct ${method} /api/${endpoint} returns 403 before accessing data`, async () => {
      state.user = { ...user }; state.error = null; state.databaseCalls = 0;
      const response = await route[method](new Request(`http://localhost/api/${endpoint}`, { method }), { params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000000" }) });
      assert.equal(response.status, 403);
      const body = await response.json();
      assert.equal(body.fields.email, "EMAIL_NOT_VERIFIED");
      assert.equal(state.databaseCalls, 0);
    });
  }
}
test("signed-out inventory requests require authentication", async () => {
  state.user = null;
  await assert.rejects(requireInventoryUser, (error) => error.status === 401);
});
test("missing or false verification flags never grant access", async () => {
  for (const emailVerified of [false, undefined, null, "true", 1]) {
    state.user = { ...user, emailVerified };
    await assert.rejects(verifiedUser, (error) => error.status === 403);
  }
});
test("verified users retain their server identity", async () => {
  state.user = { ...user, emailVerified: true };
  assert.equal((await requireInventoryUser()).id, user.id);
});
test("session failures fail closed", async () => {
  state.user = { ...user, emailVerified: true }; state.error = new Error("Auth unavailable");
  await assert.rejects(requireInventoryUser, /Unable to check your session/);
  state.error = null;
});
test("QR and dashboard data cannot bypass verification", async () => {
  state.user = { ...user }; state.databaseCalls = 0;
  await assert.rejects(() => getContainer("00000000-0000-4000-8000-000000000000"), (error) => error.status === 403);
  await assert.rejects(getDashboardSummary, (error) => error.status === 403);
  assert.equal(state.databaseCalls, 0);
});
