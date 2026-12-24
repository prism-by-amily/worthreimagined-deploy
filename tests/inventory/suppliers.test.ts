import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { archivedMatch, holdReason, itemProblems, MAX_CHANGED_PRODUCTS, parseChangeReport, parseNewSupplier, parseSupplierUpdate, problemLines, similarKey, supplierHref, supplierPageHref, supplierSearch, type DeliveredItem } from "@/lib/suppliers/suppliers";

const id = "11111111-1111-4111-8111-111111111111", other = "22222222-2222-4222-8222-222222222222";
const refused = (status: number) => (error: { status: number }) => { assert.equal(error.status, status); return true; };

describe("similar supplier names", () => {
  it("ignores case, spacing, punctuation, accents and company endings", () => {
    for (const name of ["Fresh Foods", "fresh foods ltd", "FRESH-FOODS Limited.", "Freshfoods PLC", " Fresh  Foods, Ltd. "]) assert.equal(similarKey(name), "freshfoods", name);
    assert.equal(similarKey("Café Rouge"), similarKey("Cafe Rouge")); assert.equal(similarKey("Smith's"), similarKey("Smiths")); assert.equal(similarKey("Salt & Co"), similarKey("Salt and Co"));
  });
  it("keeps different suppliers apart", () => {
    assert.notEqual(similarKey("Fresh Foods North"), similarKey("Fresh Foods South")); assert.notEqual(similarKey("Limited Edition Foods"), similarKey("Edition Foods"));
    assert.equal(similarKey("Ltd"), "ltd", "a name that is only an ending still counts"); assert.notEqual(similarKey("!!!"), similarKey("???")); assert.equal(similarKey("鮮魚"), "鮮魚");
  });
  it("finds an archived supplier only when nobody active has those details", () => {
    const archived = { name: "Dairy", normalisedName: "dairy", accountReference: "A1", archivedAt: new Date() }, active = { ...archived, accountReference: "B2", archivedAt: null };
    const draft = (accountReference: string | null) => ({ name: " Dairy ", accountReference });
    assert.equal(archivedMatch(draft(null), [archived]), archived); assert.equal(archivedMatch(draft("A1"), [archived, active]), archived);
    assert.equal(archivedMatch(draft(null), [archived, active]), null); assert.equal(archivedMatch(draft("C3"), [archived]), null); assert.equal(archivedMatch(draft(null), []), null);
  });
});

describe("supplier input", () => {
  const base = { expectedLocationId: id, expectedRevision: 1 };
  it("reads new suppliers and edits strictly", () => {
    assert.deepEqual(parseNewSupplier({ name: " Dairy ", email: "a@b.co" }), { draft: { name: "Dairy", accountReference: null, email: "a@b.co", phone: null }, confirmSimilar: false });
    assert.throws(() => parseNewSupplier({ name: "" }), refused(422)); assert.throws(() => parseNewSupplier({ name: "A", email: "nope" }), refused(422));
    assert.throws(() => parseNewSupplier({ name: "A", confirmSimilar: "yes" }), refused(422)); assert.throws(() => parseNewSupplier({ name: "A", organisationId: id }), refused(400));
    assert.deepEqual(parseSupplierUpdate({ ...base, action: "ARCHIVE" }), { ...base, action: "ARCHIVE" });
    assert.throws(() => parseSupplierUpdate({ ...base, action: "DELETE" }), refused(422)); assert.throws(() => parseSupplierUpdate({ ...base, expectedRevision: 0, action: "ARCHIVE" }), refused(422));
    assert.throws(() => parseSupplierUpdate({ ...base, action: "EDIT" }), refused(422));
  });
  it("needs a reason and between 1 and 50 different products in a change report", () => {
    const report = { expectedLocationId: id, requestKey: other, details: "New recipe has milk", productIds: [other, id] };
    assert.deepEqual(parseChangeReport(report).productIds, [id, other], "in a fixed order, so the same choice always matches");
    const many = Array.from({ length: MAX_CHANGED_PRODUCTS + 1 }, (_, index) => `33333333-3333-4333-8333-${String(index).padStart(12, "0")}`);
    for (const changes of [{ details: " " }, { details: "ab" }, { details: "x".repeat(801) }, { productIds: [] }, { productIds: [id, id] }, { productIds: ["x"] }, { productIds: many }, { requestKey: null }]) assert.throws(() => parseChangeReport({ ...report, ...changes }), refused(422));
    assert.equal(parseChangeReport({ ...report, productIds: many.slice(1) }).productIds.length, MAX_CHANGED_PRODUCTS);
    assert.ok(holdReason("n".repeat(150), "x".repeat(800)).length <= 1000, "the longest report still fits a check's evidence");
  });
  it("keeps list links and page numbers safe", () => {
    assert.deepEqual(supplierSearch({ q: "  milk ", view: "archived", page: "3" }), { q: "milk", view: "archived", page: 3 });
    assert.deepEqual(supplierSearch({ view: "everything", page: "-1" }), { q: "", view: "active", page: 1 });
    assert.equal(supplierHref({ q: "a&b", view: "archived", page: 4 }), "/suppliers?q=a%26b&view=archived"); assert.equal(supplierHref({ q: "", view: "active", page: 1 }), "/suppliers");
    assert.equal(supplierPageHref(id), `/suppliers/${id}`); assert.equal(supplierPageHref(id, 2), `/suppliers/${id}?page=2`);
  });
});

describe("delivery problems", () => {
  const good: DeliveredItem = { id, product: "Milk", unit: "ML", received: "5000", rejected: "0", quarantined: "0", batchNumber: "L1", dateType: "USE_BY", printedDate: "2026-12-30T00:00:00.000Z", reason: null, batchReason: null, dateReason: null };
  it("reports only what was recorded", () => {
    assert.deepEqual(problemLines(good), []); assert.deepEqual(problemLines({ ...good, dateType: "NOT_APPLICABLE", printedDate: null }), [], "food that needs no date has no missing date");
    assert.equal(itemProblems({ ...good, dateType: "UNKNOWN", printedDate: null }).date, true); assert.equal(itemProblems({ ...good, printedDate: null }).date, true);
    assert.deepEqual(problemLines({ ...good, rejected: "1500", quarantined: "500", reason: "Leaking", batchNumber: null, batchReason: "Not on pack" }), [
      { text: "1.5 l rejected", reason: "Leaking" }, { text: "500 ml quarantined on arrival", reason: null }, { text: "No batch number", reason: "Not on pack" },
    ]);
  });
});
