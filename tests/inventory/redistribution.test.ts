import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { collectionWindow, liveTotal, offerBlock, offerHref, offerSearch, offerUnit, parseOfferInput, validateOffer, type OfferInput, type PlannedStock } from "@/lib/redistribution/offers";
import { missingInventorySchema } from "@/lib/inventory/errors";

const now = "2026-12-11T12:00:00Z";
const id = "11111111-1111-4111-8111-111111111111";
const stock: PlannedStock = { plan: { id, kind: "REDISTRIBUTE", status: "PLANNED", revision: 1, quantity: "8000", dueAt: "2026-12-11T18:00:00Z", updatedAt: now, notes: "Arrange collection" }, batchId: id, batchCode: "B-1", batchLabel: "LOT1", name: "Juice", brand: null, unit: "ML", quantityPerContainer: "1000", available: "6000", eligible: "8000", allocated: "2000", dateType: "BEST_BEFORE", printedDate: "2026-12-12", printedDeadlineAt: "2026-12-13T00:00:00Z", productId: id, allergens: { status: "CONFIRMED", label: { contains: [], mayContain: [], details: null }, holdReason: null }, storage: "Cool", blocked: null };
const input: OfferInput = { expectedLocationId: id, planId: id, expectedRevision: 1, requestKey: id, quantity: "6000", mode: "DONATION", audience: "EVERYONE", priceMinor: 0, collectionStart: "2026-12-11T13:00:00Z", collectionEnd: "2026-12-11T17:00:00Z", notes: "Bring containers" };
describe("real redistribution offers", () => {
  it("normalises exact amounts and rejects client authority, malformed pricing and input", () => {
    assert.equal(parseOfferInput({ ...input, quantity: "006000.000000" }).quantity, "6000");
    for (const change of [{ organisationId: id }, { createdBy: "other" }, { status: "AVAILABLE" }, { quantity: "0" }, { quantity: "1e3" }, { quantity: "NaN" }, { priceMinor: 1 }, { mode: "SALE", priceMinor: 0 }, { mode: "SALE", priceMinor: 1.5 }, { audience: "__proto__" }, { collectionStart: "tomorrow" }]) assert.throws(() => parseOfferInput({ ...input, ...change }));
    assert.doesNotThrow(() => parseOfferInput({ ...input, mode: "SALE", priceMinor: 150 }));
  });
  it("limits offers to the current unallocated plan and whole unopened containers", () => {
    assert.doesNotThrow(() => validateOffer(input, stock, now, "Europe/London"));
    assert.throws(() => validateOffer({ ...input, quantity: "7000" }, stock, now, "Europe/London"), /unallocated/);
    assert.throws(() => validateOffer({ ...input, quantity: "1500" }, stock, now, "Europe/London"), /whole unopened/);
    assert.throws(() => validateOffer({ ...input, expectedRevision: 2 }, stock, now, "Europe/London"), /changed/);
    assert.throws(() => validateOffer(input, { ...stock, plan: { ...stock.plan, status: "CANCELLED" } }, now, "Europe/London"), /no longer active/);
  });
  it("requires a future collection within the plan and printed date", () => {
    assert.throws(() => validateOffer({ ...input, collectionStart: now }, stock, now, "Europe/London"), /future/);
    assert.throws(() => validateOffer({ ...input, collectionEnd: input.collectionStart }, stock, now, "Europe/London"), /after/);
    assert.throws(() => validateOffer({ ...input, collectionEnd: "2026-12-11T19:00:00Z" }, stock, now, "Europe/London"), /deadline/);
    assert.throws(() => validateOffer(input, { ...stock, printedDeadlineAt: input.collectionEnd }, now, "Europe/London"), /printed date/);
    assert(offerBlock({ ...stock, dateType: "UNKNOWN" }, now, "Europe/London"));
    assert(offerBlock({ ...stock, dateType: "BEST_BEFORE", printedDate: "2026-12-10" }, now, "Europe/London"));
    assert(offerBlock({ ...stock, available: "0" }, now, "Europe/London"));
  });
  it("can restore an ongoing collection only while its end time and stock remain valid", () => {
    const ongoing = { ...input, collectionStart: "2026-12-11T11:00:00Z" };
    assert.throws(() => validateOffer(ongoing, stock, now, "Europe/London"), /future/);
    assert.doesNotThrow(() => validateOffer(ongoing, stock, now, "Europe/London", true));
    assert.throws(() => validateOffer({ ...ongoing, collectionEnd: now }, stock, now, "Europe/London", true), /window has ended/);
    assert.throws(() => validateOffer(ongoing, { ...stock, available: "1000" }, now, "Europe/London", true), /unallocated/);
    assert.throws(() => validateOffer(ongoing, { ...stock, plan: { ...stock.plan, status: "CANCELLED" } }, now, "Europe/London", true), /no longer active/);
    assert.equal(offerSearch({ status: "DELETED" }).status, "DELETED");
  });
  it("keeps filters, pagination and convenient units consistent", () => {
    assert.deepEqual(offerSearch({ status: "__proto__", page: "-1", mode: "free" }), { q: "", status: "all", mode: "all", page: 1 });
    assert.equal(offerHref({ q: "Juice & tea", status: "PLANNED", mode: "all", page: 8 }, { page: 2 }), "/redistribution?q=Juice+%26+tea&status=PLANNED&page=2");
    assert.deepEqual(offerUnit("ML"), { label: "l", factor: 1000 });
    assert.deepEqual(offerUnit("G"), { label: "kg", factor: 1000 });
  });
  it("totals the page without counting deleted offers", () => {
    const counts = { PLANNED: 0, AVAILABLE: 0, NEEDS_REVIEW: 0, EXPIRED: 4, CANCELLED: 1, DELETED: 9 };
    assert.equal(liveTotal(counts), 5);
  });
  it("shows collection times in the restaurant's time zone", () => {
    assert.deepEqual(collectionWindow("2026-12-20T14:00:00Z", "2026-12-20T15:30:00Z", "Europe/London"), { day: "Sun 20 Dec", time: "14:00 to 15:30" });
    assert.deepEqual(collectionWindow("2026-07-20T22:30:00Z", "2026-07-21T08:00:00Z", "Europe/London"), { day: "Mon 20 Jul", time: "23:30 to Tue 21 Jul, 09:00" });
    assert.equal(collectionWindow("2026-12-21T02:00:00Z", "2026-12-21T03:00:00Z", "America/New_York").day, "Sun 20 Dec");
  });
  it("recognises a pending table migration without hiding unrelated query errors", () => {
    assert(missingInventorySchema({ code: "P2021" }));
    assert(missingInventorySchema({ code: "P2010", meta: { code: "42P01" } }));
    assert.equal(missingInventorySchema({ code: "P2010", meta: { code: "42601" } }), false);
  });
});
