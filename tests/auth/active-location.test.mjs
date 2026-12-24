import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import "../inventory/register.mjs";

// The restaurant cookie outlives sign-out, so it can belong to whoever used this
// browser before. Only the session, cookie and database are replaced here.
const state = { cookie: undefined, mine: [], failure: null };
globalThis.__worthLocationTest = state;
const stub = (source) => `data:text/javascript,${encodeURIComponent(source)}`;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/headers") return { shortCircuit: true, url: stub('export const cookies = async () => ({ get: (name) => name === "worth_location" && globalThis.__worthLocationTest.cookie ? { value: globalThis.__worthLocationTest.cookie } : undefined });') };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith("/src/lib/auth/server.ts")) return { format: "module", shortCircuit: true, source: 'export const auth = { getSession: async () => ({ data: { user: { id: "me", email: "me@example.invalid", name: "Me", emailVerified: true } }, error: null }) };' };
    if (url.endsWith("/src/lib/db.ts")) return { format: "module", shortCircuit: true, source: `
      const state = globalThis.__worthLocationTest;
      const row = ({ id, role = "OWNER", assigned }) => ({ id, organisationId: "org", timeZone: "Europe/London", currency: "GBP", organisation: { memberships: [{ role }] }, assignments: assigned ? [{ role: assigned }] : [] });
      export const getDb = () => ({
        accountProfile: { findUnique: async () => null },
        restaurantLocation: {
          findFirst: async ({ where }) => { if (state.failure) throw state.failure; const found = state.mine.find((location) => location.id === where.id); return found ? row(found) : null; },
          findMany: async ({ take }) => state.mine.slice(0, take).map(row),
        },
      });` };
    return nextLoad(url, context);
  },
});
const { activeContext } = await import("../../src/lib/inventory/context.ts");
const id = (n) => `00000000-0000-4000-8000-00000000000${n}`, elsewhere = id(9);
const set = (next) => Object.assign(state, { cookie: undefined, mine: [], failure: null }, next);

test("the saved restaurant is used when this person can open it", async () => {
  set({ cookie: id(2), mine: [{ id: id(1) }, { id: id(2) }] });
  assert.equal((await activeContext("catalogue")).locationId, id(2));
});
test("a restaurant saved by another account is ignored when this person has only one", async () => {
  set({ cookie: elsewhere, mine: [{ id: id(1) }] });
  assert.equal((await activeContext("catalogue")).locationId, id(1));
});
test("a restaurant saved by another account never picks one of several for them", async () => {
  set({ cookie: elsewhere, mine: [{ id: id(1) }, { id: id(2) }] });
  await assert.rejects(activeContext("catalogue"), (error) => error.status === 409 && /Choose a restaurant/.test(error.message));
});
test("a saved restaurant gives nothing to someone with no restaurant", async () => {
  set({ cookie: elsewhere });
  await assert.rejects(activeContext("deliveries"), (error) => error.status === 409);
});
test("staff still can't open manager areas after the fallback", async () => {
  set({ cookie: elsewhere, mine: [{ id: id(1), role: "MEMBER", assigned: "STAFF" }] });
  assert.equal((await activeContext("deliveries")).locationId, id(1));
  await assert.rejects(activeContext("catalogue"), (error) => error.status === 404 && error.fields.access === "role");
});
test("a database failure is reported, not treated as a missing restaurant", async () => {
  set({ cookie: id(1), mine: [{ id: id(1) }], failure: new Error("Database unavailable") });
  await assert.rejects(activeContext("catalogue"), /Database unavailable/);
});
