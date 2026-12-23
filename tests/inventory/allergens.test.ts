import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { allergenBlock, allergenHref, allergenLabel, allergens, allergenSearch, allergenStatus, allergenText, parseAllergenInput, sameLabel, type AllergenLabel } from "@/lib/allergens/allergens";
import { buildNotices, type NoticeSources } from "@/lib/notifications/notifications";
import { offerBlock, type PlannedStock } from "@/lib/redistribution/offers";
import { parseRegistration } from "@/lib/inventory/validation";

const id = "11111111-1111-4111-8111-111111111111", other = "22222222-2222-4222-8222-222222222222";
const label = (changes: Partial<AllergenLabel> = {}): AllergenLabel => ({ contains: ["MILK"], mayContain: ["PEANUTS"], details: null, ...changes });
const verify = (changes: Record<string, unknown> = {}) => ({ action: "VERIFY", expectedLocationId: id, expectedRevision: 0, requestKey: id, contains: ["SOYA", "MILK"], mayContain: ["PEANUTS"], details: null, evidence: "Pack label", wholeLabelRead: true, batches: [{ id, match: "CURRENT" }], ...changes });

describe("allergen labels", () => {
  it("covers exactly the 14 allergens UK law names", () => {
    assert.equal(allergens.length, 14); assert.equal(new Set(allergens.map((item) => item.code)).size, 14);
  });
  it("says every part of a label in words, including none", () => {
    assert.equal(allergenText(label()), "Contains milk. May contain peanuts.");
    assert.equal(allergenText(label({ contains: ["GLUTEN", "NUTS"], mayContain: [], details: "wheat, almonds" })), "Contains gluten, tree nuts. Named on the label: wheat, almonds.");
    assert.equal(allergenText(label({ contains: [], mayContain: [] })), "None of the 14 allergens in the ingredients.");
    assert.equal(allergenText(label({ contains: [] })), "None of the 14 allergens in the ingredients. May contain peanuts.");
  });
  it("compares labels by meaning and refuses records it doesn't understand", () => {
    const read = allergenLabel({ contains: ["SOYA", "MILK"], mayContain: [], details: "x" });
    assert.deepEqual(read.contains, ["MILK", "SOYA"]);
    assert(sameLabel(label({ details: "Wheat,  barley" }), label({ details: "wheat, barley " }))); assert(!sameLabel(label(), label({ mayContain: [] })));
    assert(!sameLabel(label({ contains: ["MILK"], mayContain: [] }), label({ contains: [], mayContain: ["MILK"] })), "may contain is never the same as contains");
    assert.throws(() => allergenLabel({ contains: ["DAIRY"], mayContain: [], details: null }), /Unknown allergen/);
  });
});

describe("saving a label check", () => {
  it("accepts a complete check and puts allergens in label order", () => {
    const input = parseAllergenInput(verify());
    assert(input.action === "VERIFY"); assert.deepEqual(input.label, { contains: ["MILK", "SOYA"], mayContain: ["PEANUTS"], details: null });
    const none = parseAllergenInput(verify({ contains: [], mayContain: [] })); assert(none.action === "VERIFY" && none.label.contains.length === 0);
  });
  it("never lets a blank, contradictory or half-read label through", () => {
    for (const wholeLabelRead of [undefined, false, "true"]) assert.throws(() => parseAllergenInput(verify({ wholeLabelRead })), /read the whole label/);
    assert.throws(() => parseAllergenInput(verify({ mayContain: ["MILK"] })), /not both/);
    for (const contains of [["GLUTEN"], ["NUTS"]]) assert.throws(() => parseAllergenInput(verify({ contains })), /Name the cereals or nuts/);
    assert.throws(() => parseAllergenInput(verify({ contains: undefined })), /contains list/); assert.throws(() => parseAllergenInput(verify({ contains: ["MILK", "MILK"] })), /contains list/);
    assert.throws(() => parseAllergenInput(verify({ contains: ["DAIRY"] })), /14 allergens/); assert.throws(() => parseAllergenInput(verify({ evidence: "  " })), /what you checked/);
  });
  it("rejects client-chosen authority and unclear batches", () => {
    for (const extra of [{ status: "VERIFIED" }, { recordedBy: "me" }, { detailsRevision: 9 }, { organisationId: id }]) assert.throws(() => parseAllergenInput(verify(extra)), /Unexpected/);
    assert.throws(() => parseAllergenInput(verify({ batches: [{ id, match: "CURRENT" }, { id, match: null }] })), /once/);
    assert.throws(() => parseAllergenInput(verify({ batches: [{ id, match: "yes" }] }))); assert.throws(() => parseAllergenInput(verify({ expectedRevision: -1 })), /Reload/);
  });
  it("a hold needs a reason and carries no allergens", () => {
    const hold = { action: "HOLD", expectedLocationId: id, expectedRevision: 1, requestKey: id };
    assert.throws(() => parseAllergenInput(hold), /Say why/);
    assert.deepEqual(parseAllergenInput({ ...hold, evidence: "New recipe" }), { ...hold, evidence: "New recipe" });
  });
});

describe("when a batch counts as checked", () => {
  const current = { status: "VERIFIED" as const, detailsRevision: 2 };
  it("needs a current check and a match made against it", () => {
    assert.equal(allergenStatus(null, null), "UNCHECKED"); assert.equal(allergenStatus(current, null), "LABEL");
    assert.equal(allergenStatus(current, { checkId: id, detailsRevision: 2 }), "CONFIRMED");
    assert.equal(allergenStatus(current, { checkId: id, detailsRevision: 1 }), "LABEL", "changed allergens undo older matches");
    assert.equal(allergenStatus(current, { checkId: null, detailsRevision: 2 }), "LABEL", "a withdrawn match");
    assert.equal(allergenStatus({ ...current, status: "ON_HOLD" }, { checkId: id, detailsRevision: 2 }), "ON_HOLD");
  });
  it("blocks an offer in every other state, whatever else is right", () => {
    const now = "2026-12-11T12:00:00Z";
    const stock = { plan: { id, kind: "REDISTRIBUTE", status: "PLANNED", revision: 1, quantity: "1", dueAt: "2026-12-11T18:00:00Z", updatedAt: now, notes: "x" }, available: "1", dateType: "NOT_APPLICABLE", printedDate: null, printedDeadlineAt: null } satisfies Partial<PlannedStock>;
    const block = (status: "CONFIRMED" | "LABEL" | "UNCHECKED" | "ON_HOLD") => offerBlock({ ...stock, allergens: { status, label: null, holdReason: null } }, now, "Europe/London");
    assert.equal(block("CONFIRMED"), null); assert.match(block("UNCHECKED")!, /product’s allergens/); assert.match(block("LABEL")!, /batch’s label/); assert.match(block("ON_HOLD")!, /on hold/);
    assert.equal(allergenBlock({ status: "CONFIRMED" }), null);
  });
  it("a delivery is only matched to a check of an existing product", () => {
    const batch = { product: { id }, trackingMode: "BULK", unit: "KG", manufacturerBatchNumber: "L1", quantityQuality: "VERIFIED", receivedQuantity: "1", acceptedQuantity: "1", rejectedQuantity: "0", quarantinedQuantity: "0", dateType: "BEST_BEFORE", printedExpiryDate: "2027-01-01", packagingCondition: "INTACT" };
    const parse = (changes: object) => parseRegistration({ expectedLocationId: id, supplier: { id }, receivedAt: "2026-12-11T12:00:00Z", batches: [{ ...batch, ...changes }] }).batches[0].allergenCheckId;
    assert.equal(parse({}), null, "nobody comparing the label stays unchecked"); assert.equal(parse({ allergenCheckId: other }), other);
    assert.throws(() => parse({ allergenCheckId: true })); assert.throws(() => parse({ allergenCheckId: other, product: { draft: { name: "New", trackingMode: "BULK", unit: "KG", storageType: "AMBIENT" } } }), /new product/);
  });
});

it("the list's address keeps its search, and ignores anything odd", () => {
  assert.deepEqual(allergenSearch({ q: " milk ", view: "hold", page: "3" }), { q: "milk", view: "hold", page: 3 });
  assert.deepEqual(allergenSearch({ view: "__proto__", page: "-1" }), { q: "", view: "all", page: 1 });
  assert.equal(allergenHref({ q: "a&b", view: "check", page: 4 }), "/allergens?q=a%26b&view=check"); assert.equal(allergenHref({ q: "", view: "all", page: 1 }), "/allergens");
});
it("the bell asks for a label only while it holds up an offer", () => {
  const quiet: NoticeSources = { dates: { pastUseBy: 0, pastBestBefore: 0, undated: 0, useByToday: 0, useByTomorrow: 0 }, approvals: { count: 0, oldest: null }, plans: { count: 0, first: null }, allergens: { count: 0, first: null }, counts: { due: 0, urgent: 0 } };
  const build = (held: NoticeSources["allergens"]) => buildNotices({ ...quiet, allergens: held }, "2026-07-14T09:00:00Z", "Europe/London");
  assert.deepEqual(build({ count: 0, first: null }).items, []); assert.deepEqual(build(null).missing, ["allergen checks"]);
  const [one] = build({ count: 1, first: { id, product: "Rice" } }).items, [many] = build({ count: 3, first: { id, product: "Rice" } }).items;
  assert.equal(one.title, "Check the allergens in Rice"); assert.equal(one.href, `/inventory/products/${id}/allergens`);
  assert.equal(many.title, "Check allergens on 3 products"); assert.equal(many.href, "/allergens");
});
