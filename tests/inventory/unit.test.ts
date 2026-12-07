import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { batchQuantities, canonical, unitInfo } from "@/lib/inventory/quantities";
import { batchCosts } from "@/lib/inventory/costs";
import { localReceivedAt, printedDeadline } from "@/lib/inventory/deadlines";
import { parseOpeningRule, parseProduct, parseRegistration } from "@/lib/inventory/validation";
import type { BatchInput, ProductDraft, RegistrationInput } from "@/lib/inventory/types";
import { inventoryHref, inventorySearch, recordedProduct, stockDate, stockMoney, stockQuantity } from "@/lib/inventory/listing";
import { openingHours, openingDurationLabel, openingDurationUnit, openingRuleComplete } from "@/lib/inventory/opening-rules";
import { expiryNotice, expiryWindowEnd } from "@/lib/inventory/expiry";
import { containerHref, containerReturnTo, labelAppUrl, printedExpiryLabel } from "@/lib/inventory/container-labels";
import { qrSymbol } from "@/lib/inventory/qr";
import { decodeQrSvg } from "./qr-decode";
import { sameRequestOrigin } from "@/lib/request-origin";

const productId = "11111111-1111-4111-8111-111111111111";
const locationId = "22222222-2222-4222-8222-222222222222";
const supplierId = "33333333-3333-4333-8333-333333333333";
const storageId = "44444444-4444-4444-8444-444444444444";
const quarantineId = "55555555-5555-4555-8555-555555555555";

describe("container labels", () => {
  it("keeps CSRF checks bound to the actual host and scheme when listening on the LAN", () => {
    const request = (origin: string, host = "192.168.0.173:3200", extra = {}) => new Request("http://0.0.0.0:3200/api/stock-registrations", { headers: { origin, host, ...extra } });
    assert(sameRequestOrigin(request("http://192.168.0.173:3200")));
    assert(sameRequestOrigin(request("http://localhost:3200", "localhost:3200")));
    for (const origin of ["null", "", "https://192.168.0.173:3200", "http://untrusted.com", "http://192.168.0.173:3201", "http://192.168.0.173:3200/path"]) assert(!sameRequestOrigin(request(origin)));
    assert(!sameRequestOrigin(request("https://untrusted.com", "192.168.0.173:3200", { "x-forwarded-host": "untrusted.com" })));
    assert(!sameRequestOrigin(new Request("http://localhost:3200")));
  });
  it("requires an explicit phone-reachable origin and rejects local and malformed URLs", () => {
    for (const value of [undefined, "", "http://localhost:3200", "http://localhost.:3200", "http://app.localhost", "http://127.0.0.2:3200", "http://2130706433", "http://0.0.0.0", "http://[::1]", "http://[::]", "https://example.com", "https://worth.invalid", "javascript:alert(1)", "ftp://worth.company", "https://user:pass@worth.company", "https://worth.company/path", "https://worth.company/?token=secret", "https://worth.company/#x"]) {
      assert(labelAppUrl(value).error, String(value));
    }
    assert.equal(labelAppUrl(" https://worth.company/ ").url, "https://worth.company");
    assert(labelAppUrl("http://192.168.1.50:3200").error);
    assert.equal(labelAppUrl("https://192.168.1.50:3200").url, "https://192.168.1.50:3200");
    assert.equal(labelAppUrl("https://worth.local:3200").url, "https://worth.local:3200");
  });
  it("preserves only exact container destinations through sign-in", () => {
    const href = containerHref(productId);
    assert.equal(containerReturnTo(href), href);
    for (const value of [undefined, [href], "https://untrusted.com", "//untrusted.com", "/\\untrusted.com", "/inventory/containers/no-id", href + "?next=https://untrusted.com", href + "/../..", "/dashboard"]) assert.equal(containerReturnTo(value), null);
  });
  it("prints the calendar expiry with its date type and keeps missing dates explicit", () => {
    assert.equal(printedExpiryLabel("USE_BY", "2026-12-10T00:00:00.000Z"), "Use by: 10 Dec 2026");
    assert.equal(printedExpiryLabel("BEST_BEFORE", "2026-12-10"), "Best before: 10 Dec 2026");
    assert.equal(printedExpiryLabel("UNKNOWN", null), "Printed expiry: not recorded");
    assert.equal(printedExpiryLabel("USE_BY", null), "Printed expiry: not recorded");
    assert.equal(printedExpiryLabel("NOT_APPLICABLE", null), "Printed expiry: not applicable");
  });
  it("produces a decodable, stable symbol for the exact authenticated container URL", () => {
    const url = "https://worth.company" + containerHref(productId);
    const qr = qrSymbol(url);
    assert.equal(decodeQrSvg(`<svg viewBox="0 0 ${qr.size} ${qr.size}"><path d="${qr.path}"/></svg>`), url);
    assert.deepEqual(qrSymbol(url), qr);
  });
});

function bottleBatch(changes: Partial<BatchInput> = {}): BatchInput {
  return {
    product: { id: productId }, trackingMode: "PACKAGED", unit: "L",
    manufacturerBatchNumber: "OJ-LABEL-123", missingBatchReason: null,
    quantityQuality: "VERIFIED", quantityPerContainer: "1",
    receivedContainerCount: 10, acceptedContainerCount: 10,
    rejectedContainerCount: 0, quarantinedContainerCount: 0,
    receivedQuantity: null, acceptedQuantity: null, rejectedQuantity: null, quarantinedQuantity: null,
    dateType: "USE_BY", printedExpiryDate: "2026-12-10", missingDateReason: null,
    storageLocationId: storageId, quarantineStorageLocationId: null,
    packagingCondition: "INTACT", deliveryTemperature: null,
    dispositionReason: null, qualityReviewNote: null,
    cost: { basis: "PER_CONTAINER", amount: "1.20", currency: "GBP" },
    ...changes,
  };
}

function bulkBatch(changes: Partial<BatchInput> = {}): BatchInput {
  return bottleBatch({
    trackingMode: "BULK", unit: "KG", quantityPerContainer: null,
    receivedContainerCount: null, acceptedContainerCount: null,
    rejectedContainerCount: null, quarantinedContainerCount: null,
    receivedQuantity: "2.75", acceptedQuantity: "2.5", rejectedQuantity: "0.1", quarantinedQuantity: "0.15",
    quarantineStorageLocationId: quarantineId, dispositionReason: "Some packaging damaged; retain remainder for review",
    quantityQuality: "ESTIMATED", cost: { basis: "PER_UNIT", amount: "3.20", currency: "GBP" },
    ...changes,
  });
}

function registration(batch = bottleBatch()): RegistrationInput {
  return { expectedLocationId: locationId, supplier: { id: supplierId }, receivedAt: "2026-12-04T10:30:00Z", invoiceReference: "INV-TEST", notes: null, batches: [batch] };
}

function product(changes: Partial<ProductDraft> = {}): ProductDraft {
  return {
    name: "Orange juice", brand: "Label brand", categoryId: null, categoryName: "Drinks", barcode: "0012345678901",
    packagingType: "Bottle", trackingMode: "PACKAGED", quantityPerContainer: "1", unit: "L", storageType: "AMBIENT",
    storageInstructions: null, temperatureCheckRequired: false, minimumDeliveryTemperature: null, maximumDeliveryTemperature: null,
    manufacturerOpeningInstructions: null, openingLifeHours: null, openingRuleVerification: "UNKNOWN", afterOpeningStorageType: null, afterOpeningStorageInstructions: null, openingRuleEvidence: null, safetyEvidence: null,
    allergens: null, allergenVerification: "UNKNOWN", minimumStockLevel: null, ...changes,
  };
}

describe("inventory quantities and purchase costs", () => {
  it("receives ten one-litre bottles as 10,000ml while preserving ten containers", () => {
    const parsed = parseRegistration(registration());
    const quantities = batchQuantities(parsed.batches[0]);
    assert.equal(parsed.batches[0].receivedContainerCount, 10);
    assert.equal(quantities.capacity?.toFixed(), "1000");
    assert.equal(quantities.received.toFixed(), "10000");
    assert.equal(quantities.accepted.toFixed(), "10000");
    assert.equal(quantities.unit, "ML");
    assert.equal(batchCosts(parsed.batches[0]).total?.toFixed(), "12");
  });

  it("keeps accepted, rejected and quarantined quantities separate", () => {
    const parsed = parseRegistration(registration(bottleBatch({ acceptedContainerCount: 7, rejectedContainerCount: 2, quarantinedContainerCount: 1, quarantineStorageLocationId: quarantineId, dispositionReason: "Damaged or awaiting checks" })));
    const q = batchQuantities(parsed.batches[0]);
    assert.deepEqual([q.accepted.toFixed(), q.rejected.toFixed(), q.quarantined.toFixed()], ["7000", "2000", "1000"]);
    assert(q.accepted.plus(q.rejected).plus(q.quarantined).eq(q.received));
  });

  it("records an entirely rejected delivery with zero accepted stock", () => {
    const batch = parseRegistration(registration(bottleBatch({ acceptedContainerCount: 0, rejectedContainerCount: 10, storageLocationId: null, dispositionReason: "Delivery rejected" }))).batches[0];
    assert.equal(batchQuantities(batch).accepted.toFixed(), "0");
    assert.equal(batchQuantities(batch).rejected.toFixed(), "10000");
  });

  it("normalises bulk weight exactly without container counts", () => {
    const batch = parseRegistration(registration(bulkBatch())).batches[0];
    const q = batchQuantities(batch);
    assert.equal(batch.receivedContainerCount, null);
    assert.equal(q.capacity, null);
    assert.equal(q.unit, "G");
    assert.deepEqual([q.received.toFixed(), q.accepted.toFixed(), q.rejected.toFixed(), q.quarantined.toFixed()], ["2750", "2500", "100", "150"]);
    assert.equal(batchCosts(batch).total?.toFixed(), "8.8");
  });

  it("converts only explicit compatible dimensions", () => {
    assert(canonical("0.125", "KG").eq(canonical("125", "G")));
    assert(canonical("0.75", "L").eq(canonical("750", "ML")));
    assert.notEqual(unitInfo("KG").base, unitInfo("L").base);
    assert.notEqual(unitInfo("EACH").base, unitInfo("G").base);
  });

  it("keeps an unknown cost distinct from an explicit zero cost", () => {
    assert.equal(batchCosts(bottleBatch({ cost: null })).total, null);
    assert.equal(batchCosts(bottleBatch({ cost: { basis: "TOTAL_BATCH", amount: "0", currency: "GBP" } })).total?.toFixed(), "0");
  });

  it("uses the selected cost basis without floating-point rounding errors", () => {
    assert.equal(batchCosts(bottleBatch({ cost: { basis: "TOTAL_BATCH", amount: "12.34", currency: "GBP" } })).total?.toFixed(), "12.34");
    assert.equal(batchCosts(bottleBatch({ quantityPerContainer: "0.1", cost: { basis: "PER_UNIT", amount: "0.1", currency: "GBP" } })).total?.toFixed(), "0.1");
    assert.throws(() => batchCosts(bulkBatch({ cost: { basis: "PER_CONTAINER", amount: "1", currency: "GBP" } })), /Per-container/);
  });
});

describe("registration validation", () => {
  it("rejects negative, zero, fractional-container, non-finite and excessive quantities", () => {
    for (const invalid of ["-1", "0", "NaN", "Infinity", "1e3", "100000000000000", "0.0000001"]) {
      assert.throws(() => parseRegistration(registration(bottleBatch({ quantityPerContainer: invalid }))));
    }
    assert.throws(() => parseRegistration(registration(bottleBatch({ receivedContainerCount: 1.5 }))));
    assert.throws(() => parseRegistration(registration(bottleBatch({ receivedContainerCount: -1 }))));
    assert.throws(() => parseRegistration(registration(bottleBatch({ receivedContainerCount: 2001 }))));
    assert.throws(() => parseRegistration(registration(bulkBatch({ acceptedQuantity: "-0.1" }))));
    assert.throws(() => parseRegistration(registration(bulkBatch({ unit: "EACH" }))));
  });

  it("rejects mixed tracking fields and quantities that do not reconcile", () => {
    assert.throws(() => parseRegistration(registration(bottleBatch({ receivedQuantity: "10" }))), /container counts/);
    assert.throws(() => parseRegistration(registration(bulkBatch({ quantityPerContainer: "1" }))), /container capacity/);
    assert.throws(() => parseRegistration(registration(bulkBatch({ receivedContainerCount: 2 }))), /does not apply/);
    assert.throws(() => parseRegistration(registration(bottleBatch({ acceptedContainerCount: 9 }))), /must equal/);
  });

  it("allows unassigned storage while requiring reasons for rejected or quarantined stock", () => {
    assert.equal(parseRegistration(registration(bottleBatch({ storageLocationId: null }))).batches[0].storageLocationId, null);
    assert.equal(parseRegistration(registration(bulkBatch({ storageLocationId: null, quarantineStorageLocationId: null }))).batches[0].quarantineStorageLocationId, null);
    assert.throws(() => parseRegistration(registration(bottleBatch({ storageLocationId: "not-a-uuid" }))), /storage/);
    assert.throws(() => parseRegistration(registration(bulkBatch({ dispositionReason: null }))), /Explain/);
  });

  it("preserves a missing manufacturer lot only with an explicit explanation", () => {
    assert.throws(() => parseRegistration(registration(bottleBatch({ manufacturerBatchNumber: null }))), /manufacturer batch/);
    const batch = parseRegistration(registration(bottleBatch({ manufacturerBatchNumber: null, missingBatchReason: "Not present on supplier packaging" }))).batches[0];
    assert.equal(batch.manufacturerBatchNumber, null);
    assert.equal(batch.missingBatchReason, "Not present on supplier packaging");
  });

  it("keeps unknown and not-applicable dates distinct without inventing an expiry", () => {
    for (const dateType of ["UNKNOWN", "NOT_APPLICABLE"] as const) {
      assert.throws(() => parseRegistration(registration(bottleBatch({ dateType, printedExpiryDate: null }))), /Explain/);
      const batch = parseRegistration(registration(bottleBatch({ dateType, printedExpiryDate: null, missingDateReason: "Manufacturer label requires review", acceptedContainerCount: 0, quarantinedContainerCount: 10, quarantineStorageLocationId: quarantineId, dispositionReason: "Await verification" }))).batches[0];
      assert.equal(batch.dateType, dateType);
      assert.equal(batch.printedExpiryDate, null);
    }
    assert.throws(() => parseRegistration(registration(bottleBatch({ printedExpiryDate: "2026-02-30" }))), /calendar date/);
    assert.throws(() => parseRegistration(registration(bottleBatch({ printedExpiryDate: "2026-12-10T00:00:00Z" }))));
  });

  it("does not accept client staff, organisation or calculated-total fields", () => {
    for (const key of ["staffId", "organisationId", "totalPurchaseValue"]) {
      assert.throws(() => parseRegistration({ ...registration(), [key]: "forged" }), /Unexpected/);
    }
    assert.throws(() => parseRegistration({ ...registration(), receivedAt: "2026-12-04T10:30" }), /timezone offset/);
  });

  it("preserves distinct printed lot/date combinations in one receipt", () => {
    const request = registration();
    request.batches.push(bottleBatch({ manufacturerBatchNumber: "OJ-LABEL-456", printedExpiryDate: "2026-12-12" }));
    const parsed = parseRegistration(request);
    assert.equal(parsed.batches.length, 2);
    assert.deepEqual(parsed.batches.map((b) => [b.manufacturerBatchNumber, b.printedExpiryDate]), [["OJ-LABEL-123", "2026-12-10"], ["OJ-LABEL-456", "2026-12-12"]]);
  });
});

describe("catalogue safety information", () => {
  it("does not invent opening instructions or claim missing allergens are absent", () => {
    const parsed = parseProduct(product());
    assert.equal(parsed.manufacturerOpeningInstructions, null);
    assert.equal(parsed.openingLifeHours, null);
    assert.equal(parsed.openingRuleVerification, "UNKNOWN");
    assert.equal(parsed.allergens, null);
    assert.equal(parsed.allergenVerification, "UNKNOWN");
    assert.equal(parsed.barcode, "0012345678901");
  });

  it("requires instructions, duration, storage and evidence for verified opening rules", () => {
    assert.throws(() => parseProduct(product({ openingRuleVerification: "VERIFIED" })), /instructions, duration, storage and evidence/);
    const parsed = parseProduct(product({ manufacturerOpeningInstructions: "Use within 48 hours of opening", openingLifeHours: "48", openingRuleVerification: "VERIFIED", afterOpeningStorageType: "CHILLED", openingRuleEvidence: "Manufacturer label checked" }));
    assert.equal(parsed.openingLifeHours, "48");
  });

  it("requires explicit allergen information and verification evidence", () => {
    assert.throws(() => parseProduct(product({ allergenVerification: "VERIFIED" })), /allergen information/);
    assert.throws(() => parseProduct(product({ allergens: [], allergenVerification: "VERIFIED" })), /evidence/i);
    const parsed = parseProduct(product({ allergens: [], allergenVerification: "VERIFIED", safetyEvidence: "Manufacturer declaration checked" }));
    assert.deepEqual(parsed.allergens, []);
    assert.equal(parsed.allergenVerification, "VERIFIED");
  });

  it("rejects reversed temperature bounds and incompatible product fields", () => {
    assert.throws(() => parseProduct(product({ minimumDeliveryTemperature: "5", maximumDeliveryTemperature: "2" })), /Minimum temperature/);
    assert.throws(() => parseProduct(product({ trackingMode: "BULK", quantityPerContainer: "1" })), /Bulk products/);
    assert.throws(() => parseProduct(product({ unit: "EACH", quantityPerContainer: "0.5" })), /whole quantities/);
  });
});

describe("restaurant-local dates", () => {
  it("turns a printed calendar date into the next local midnight, not UTC noon or date start", () => {
    assert.equal(printedDeadline("2026-12-04", "Europe/London")?.toISOString(), "2026-12-05T00:00:00.000Z");
    assert.equal(printedDeadline("2026-07-04", "Europe/London")?.toISOString(), "2026-07-04T23:00:00.000Z");
    assert.equal(printedDeadline(null, "Europe/London"), null);
  });

  it("handles the 23-hour spring day and 25-hour autumn day", () => {
    const springStart = printedDeadline("2026-03-28", "Europe/London")!.getTime();
    const springEnd = printedDeadline("2026-03-29", "Europe/London")!.getTime();
    const autumnStart = printedDeadline("2026-10-24", "Europe/London")!.getTime();
    const autumnEnd = printedDeadline("2026-10-25", "Europe/London")!.getTime();
    assert.equal((springEnd - springStart) / 3_600_000, 23);
    assert.equal((autumnEnd - autumnStart) / 3_600_000, 25);
  });

  it("rejects nonexistent and ambiguous local receipt times", () => {
    assert.throws(() => localReceivedAt("2026-03-29T01:30", "Europe/London"), /ambiguous or does not exist/);
    assert.throws(() => localReceivedAt("2026-10-25T01:30", "Europe/London"), /ambiguous or does not exist/);
    assert.equal(localReceivedAt("2026-07-04T10:30", "Europe/London"), "2026-07-04T09:30:00Z");
  });
});

describe("inventory browsing", () => {
  it("normalises search and filters and rejects invalid page values", () => {
    assert.deepEqual(inventorySearch({ q: "  Orange juice  ", filter: "quarantined", page: "2" }), { q: "Orange juice", filter: "quarantined", page: 2 });
    for (const page of ["0", "-1", "Infinity", "1e3", "1.5", "999999999999999"]) assert.equal(inventorySearch({ page }).page, 1);
    assert.equal(inventorySearch({ filter: "forged" }).filter, "all");
    assert.equal(inventorySearch({ q: "x".repeat(200) }).q.length, 150);
    assert.equal(inventorySearch({ q: ["first", "second"] }).q, "first");
  });

  it("keeps search and disposition filters when changing pages", () => {
    const search = inventorySearch({ q: "Salt & pepper / 50%", filter: "rejected" });
    const url = new URL(inventoryHref(search, 3), "http://localhost");
    assert.equal(url.pathname, "/inventory");
    assert.equal(url.searchParams.get("q"), search.q);
    assert.equal(url.searchParams.get("filter"), "rejected");
    assert.equal(url.searchParams.get("page"), "3");
    assert.equal(inventoryHref(inventorySearch({})), "/inventory");
  });

  it("displays packaged and bulk quantities without losing decimal precision", () => {
    assert.equal(stockQuantity("10000", "ML"), "10 l");
    assert.equal(stockQuantity("7250", "G"), "7.25 kg");
    assert.equal(stockQuantity("0.000001", "G"), "0.000001 g");
    assert.equal(stockQuantity("99999999999999.999999", "ML"), "99,999,999,999.999999999 l");
    assert.equal(stockQuantity("1", "EACH"), "1 piece");
    assert.equal(stockQuantity("0", "EACH"), "0 pieces");
  });

  it("keeps missing purchase costs distinct from a free delivery", () => {
    assert.equal(stockMoney(null, "GBP"), "Not recorded");
    assert.equal(stockMoney("0", "GBP"), "£0.00");
    assert.equal(stockMoney("12.345", "GBP"), "£12.35");
  });

  it("uses calendar dates for labels and restaurant-local time for deliveries", () => {
    assert.equal(stockDate("2026-12-04T00:00:00.000Z", "America/Los_Angeles"), "4 Dec 2026");
    assert.equal(stockDate("2026-07-04T23:30:00.000Z", "Europe/London", true), "5 Jul 2026, 00:30");
    assert.equal(stockDate(null, "Europe/London"), "Not recorded");
  });

  it("does not expose internal snapshot fields or invent missing allergens", () => {
    assert.deepEqual(recordedProduct(null), {});
    assert.deepEqual(recordedProduct({ name: "Juice", createdBy: "private-user", organisationId: "private-org", allergens: null }), { name: "Juice" });
    assert.deepEqual(recordedProduct({ allergens: ["Milk"], allergenVerification: "UNVERIFIED" }), { allergens: ["Milk"], allergenVerification: "UNVERIFIED" });
    assert.deepEqual(recordedProduct({ allergens: [null] }), {});
  });
});

describe("ten-day expiry reminders", () => {
  const asOf = "2026-12-04T12:00:00.000Z";

  it("flags ten days inclusively without flagging eleven days", () => {
    assert.deepEqual(expiryNotice("USE_BY", "2026-12-14T00:00:00.000Z", asOf, "Europe/London"), { days: 10, label: "Expires in 10 days", tone: "soon" });
    assert.equal(expiryNotice("USE_BY", "2026-12-15", asOf, "Europe/London"), null);
  });

  it("uses clear wording and urgency for today, tomorrow and three days", () => {
    assert.deepEqual(expiryNotice("USE_BY", "2026-12-04", asOf, "Europe/London"), { days: 0, label: "Expires today", tone: "urgent" });
    assert.deepEqual(expiryNotice("USE_BY", "2026-12-05", asOf, "Europe/London"), { days: 1, label: "Expires in 1 day", tone: "urgent" });
    assert.equal(expiryNotice("USE_BY", "2026-12-07", asOf, "Europe/London")?.tone, "urgent");
    assert.equal(expiryNotice("USE_BY", "2026-12-08", asOf, "Europe/London")?.tone, "soon");
  });

  it("keeps expired use-by and overdue best-before dates distinct", () => {
    assert.deepEqual(expiryNotice("USE_BY", "2026-12-03", asOf, "Europe/London"), { days: -1, label: "Expired 1 day ago", tone: "expired" });
    assert.deepEqual(expiryNotice("BEST_BEFORE", "2026-12-02", asOf, "Europe/London"), { days: -2, label: "Best before passed 2 days ago", tone: "overdue" });
    assert.equal(expiryNotice("BEST_BEFORE", "2026-12-04", asOf, "Europe/London")?.label, "Best before today");
    assert.equal(expiryNotice("BEST_BEFORE", "2026-12-14", asOf, "Europe/London")?.label, "Best before in 10 days");
  });

  it("does not invent expiry dates for unknown, not-applicable or invalid data", () => {
    assert.equal(expiryNotice("USE_BY", null, asOf, "Europe/London"), null);
    assert.equal(expiryNotice("UNKNOWN", "2026-12-04", asOf, "Europe/London"), null);
    assert.equal(expiryNotice("NOT_APPLICABLE", "2026-12-04", asOf, "Europe/London"), null);
    assert.equal(expiryNotice("USE_BY", "2026-02-30", asOf, "Europe/London"), null);
  });

  it("counts restaurant-local calendar days rather than UTC days", () => {
    assert.equal(expiryNotice("USE_BY", "2026-07-05", "2026-07-04T23:30:00Z", "Europe/London")?.label, "Expires today");
    assert.equal(expiryNotice("USE_BY", "2026-12-05", "2026-12-05T00:30:00Z", "America/Los_Angeles")?.label, "Expires in 1 day");
  });

  it("keeps the countdown correct across spring and autumn DST changes", () => {
    assert.equal(expiryNotice("USE_BY", "2026-03-29", "2026-03-28T23:30:00Z", "Europe/London")?.days, 1);
    assert.equal(expiryNotice("USE_BY", "2026-10-25", "2026-10-24T23:30:00Z", "Europe/London")?.days, 0);
  });

  it("includes all of the tenth printed date in the dashboard window", () => {
    assert.equal(expiryWindowEnd(asOf, "Europe/London").toISOString(), "2026-12-15T00:00:00.000Z");
    assert.equal(expiryWindowEnd("2026-03-20T12:00:00Z", "Europe/London").toISOString(), "2026-03-30T23:00:00.000Z");
    assert.equal(expiryWindowEnd("2026-10-20T12:00:00Z", "Europe/London").toISOString(), "2026-10-31T00:00:00.000Z");
  });
});

describe("product opening rules", () => {
  const complete = () => ({ manufacturerOpeningInstructions: "Use within three days after opening; keep refrigerated", openingLifeHours: "72", openingRuleVerification: "VERIFIED" as const, afterOpeningStorageType: "CHILLED" as const, afterOpeningStorageInstructions: "Refrigerate and keep the lid closed", openingRuleEvidence: "Manufacturer label reviewed" });

  it("stores days as exact hours and keeps unknown durations unknown", () => {
    assert.equal(openingHours("3", "DAYS"), "72");
    assert.equal(openingHours("0.5", "DAYS"), "12");
    assert.equal(openingHours("36", "HOURS"), "36");
    assert.equal(openingHours("", "DAYS"), null);
    assert.equal(openingDurationLabel("72"), "3 days");
    assert.equal(openingDurationLabel("24"), "1 day");
    assert.equal(openingDurationLabel("1"), "1 hour");
    assert.equal(openingDurationLabel(null), "Unknown");
    assert.equal(openingDurationUnit("36"), "HOURS");
  });

  it("requires all verified rule fields, with errors identifying each omission", () => {
    const rule = parseOpeningRule(complete());
    assert.equal(rule.afterOpeningStorageType, "CHILLED");
    assert(openingRuleComplete(rule));
    for (const field of ["manufacturerOpeningInstructions", "openingLifeHours", "afterOpeningStorageType", "openingRuleEvidence"] as const) {
      assert.throws(() => parseOpeningRule({ ...complete(), [field]: null }), (cause: unknown) => typeof cause === "object" && cause !== null && "fields" in cause && Boolean((cause.fields as Record<string, string>)[field]));
    }
  });

  it("accepts incomplete recorded rules without treating them as verified", () => {
    const unknown = parseOpeningRule({});
    assert.equal(unknown.openingLifeHours, null);
    assert.equal(unknown.afterOpeningStorageType, null);
    assert.equal(unknown.openingRuleEvidence, null);
    assert(!openingRuleComplete(unknown));
    const recorded = parseOpeningRule({ ...complete(), openingRuleVerification: "UNVERIFIED", afterOpeningStorageType: null });
    assert.equal(recorded.openingLifeHours, "72");
    assert(!openingRuleComplete(recorded));
  });

  it("rejects zero, negative, excessive and over-precise opening durations", () => {
    for (const openingLifeHours of ["0", "-1", "NaN", "Infinity", "1000000000", "0.0001"]) assert.throws(() => parseOpeningRule({ ...complete(), openingLifeHours }));
    assert.throws(() => parseOpeningRule({ ...complete(), afterOpeningStorageType: "UNKNOWN" }));
  });

  it("keeps storage after opening separate from sealed-stock storage", () => {
    const parsed = parseProduct(product({ ...complete(), storageType: "AMBIENT" }));
    assert.equal(parsed.storageType, "AMBIENT");
    assert.equal(parsed.afterOpeningStorageType, "CHILLED");
    assert.equal(parsed.safetyEvidence, null);
    assert.equal(parsed.openingRuleEvidence, "Manufacturer label reviewed");
  });

  it("rejects client-supplied verification identities, dates and unrelated product edits", () => {
    for (const field of ["openingRuleVerifiedBy", "openingRuleVerifiedAt", "organisationId", "name", "safetyEvidence"]) assert.throws(() => parseOpeningRule({ ...complete(), [field]: "forged" }), /Unexpected/);
  });

  it("preserves the new rule fields when reading a batch product snapshot", () => {
    const snapshot = recordedProduct({ ...complete(), afterOpeningStorageInstructions: "Keep chilled", openingRuleVerifiedBy: "private-staff-id" });
    assert.equal(snapshot.afterOpeningStorageType, "CHILLED");
    assert.equal(snapshot.afterOpeningStorageInstructions, "Keep chilled");
    assert.equal(snapshot.openingRuleEvidence, complete().openingRuleEvidence);
    assert(!("openingRuleVerifiedBy" in snapshot));
    assert.equal(recordedProduct({ openingLifeHours: "72" }).afterOpeningStorageType, undefined);
  });
});
