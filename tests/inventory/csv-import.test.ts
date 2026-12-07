import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { CSV_MAX_BYTES, csvProduct, csvRegistrationRow, csvStorage, csvValues, detectCsvMapping, readStockCsv, validateCsvMapping, type CsvDefaults } from "@/lib/inventory/csv-import";
import { batchQuantities } from "@/lib/inventory/quantities";
import { batchCosts } from "@/lib/inventory/costs";
import { stockVerification } from "@/lib/inventory/stock-checks";
import type { InventoryContext } from "@/lib/inventory/context";
import type { StorageOption } from "@/lib/inventory/types";

const locationId = "22222222-2222-4222-8222-222222222222", storageId = "44444444-4444-4444-8444-444444444444";
const defaults: CsvDefaults = { supplierName: "Wholesale", receivedAt: "2026-12-07T10:00:00Z", storageLocationId: storageId, quarantineStorageLocationId: "", packagingCondition: "INTACT", dateFormat: "ISO" };
const refs = { supplier: { draft: { name: "Wholesale", accountReference: null, email: null, phone: null } }, storageId, quarantineId: storageId };
const base = { productName: "Olive oil", trackingMode: "PACKAGED", unit: "L", quantityPerContainer: "1", quantity: "10", manufacturerBatchNumber: "OIL-001", bestBefore: "2027-01-31", storageType: "AMBIENT" };
function convert(changes: Record<string, string> = {}, overrides: Partial<CsvDefaults> = {}) {
  const v = { ...base, ...changes };
  return csvRegistrationRow(v, { ...defaults, ...overrides }, locationId, csvProduct(v), refs);
}

describe("supplier CSV parsing", () => {
  it("handles BOM, CRLF, quoted commas, escaped quotes and embedded newlines", () => {
    assert.deepEqual(readStockCsv('\uFEFFProduct,Notes\r\n"Rice, white","Label says ""dry""\nKeep sealed"\r\n'), { headers: ["Product", "Notes"], rows: [["Rice, white", 'Label says "dry"\nKeep sealed']] });
  });
  it("detects semicolon and tab-delimited files outside quoted fields", () => {
    assert.deepEqual(readStockCsv('Product;Notes\nOil;"a,b"').rows, [["Oil", "a,b"]]);
    assert.deepEqual(readStockCsv('Product\tQuantity\nRice\t10').headers, ["Product", "Quantity"]);
  });
  it("rejects malformed quotes and unequal column counts", () => {
    for (const csv of ['Name,Qty\n"Oil,10', 'Name,Qty\nOi"l,10', 'Name,Qty\n"Oil"oops,10', 'Name,Qty\nOil,10,20']) assert.throws(() => readStockCsv(csv));
  });
  it("bounds file size, row count and invalid headers", () => {
    assert.throws(() => readStockCsv("x".repeat(CSV_MAX_BYTES + 1)), /100 KB/);
    assert.throws(() => readStockCsv('Product,Qty\n' + 'Oil,1\n'.repeat(21)), /20 stock rows/);
    assert.throws(() => readStockCsv('Product name,product_name\nOil,Rice'), /unique/);
    assert.throws(() => readStockCsv('Name,\nOil,10'), /non-empty/);
    assert.throws(() => readStockCsv('Name,Qty\nOil,\0'), /UTF-8/);
    assert.throws(() => readStockCsv('Name,Qty\n'), /at least one/);
  });
  it("recognises aliases, preserves leading zeros and validates mapping choices", () => {
    const table = readStockCsv('Item Description,EAN,Qty,Lot Number,Best Before\nOil,0001234567890,10,001,2027-01-31');
    const mapping = detectCsvMapping(table.headers);
    assert.deepEqual(csvValues(table, mapping, table.rows[0]), { productName: "Oil", barcode: "0001234567890", quantity: "10", manufacturerBatchNumber: "001", bestBefore: "2027-01-31" });
    validateCsvMapping(table, mapping);
    assert.throws(() => validateCsvMapping(table, { quantity: "Missing" }), /valid CSV columns/);
    assert.throws(() => validateCsvMapping(table, { quantity: "Qty", productName: "Qty" }), /more than once/);
    assert.equal(detectCsvMapping(["Product", "Description", "Quantity"]).productName, undefined);
  });
});

describe("CSV stock registration", () => {
  it("converts cases into individual containers with exact quantities and costs", () => {
    const batch = convert({ unitsPerCase: "6", price: "1.25", costBasis: "PER_CONTAINER" }).batches[0];
    assert.equal(batch.receivedContainerCount, 60);
    assert.equal(batchQuantities(batch).received.toFixed(), "60000");
    assert.equal(batchCosts(batch).total?.toFixed(), "75");
  });
  it("keeps bulk weights and partial acceptance balanced", () => {
    const batch = convert({ trackingMode: "BULK", unit: "KG", quantityPerContainer: "", quantity: "7.25", accepted: "6", rejected: "1", quarantined: "0.25", disposition: "PARTIAL", dispositionReason: "Delivery checked" }).batches[0];
    assert.equal(batch.receivedContainerCount, null);
    assert.equal(batchQuantities(batch).received.toFixed(), "7250");
    assert.throws(() => convert({ received: "7.25", accepted: "100" }));
  });
  it("does not invent the price basis, date type, quantity or measurement unit", () => {
    assert.throws(() => convert({ price: "1.25" }), /price basis/);
    assert.throws(() => convert({ unit: "" }), /measurement unit/);
    assert.throws(() => convert({ quantity: "" }), /Quantities/);
    const batch = convert({ bestBefore: "", missingDateReason: "Supplier did not supply a date" }).batches[0];
    assert.equal(batch.dateType, "UNKNOWN"); assert.equal(batch.printedExpiryDate, null);
    assert.equal(convert().batches[0].cost, null);
    assert.equal(convert({ price: "0", costBasis: "TOTAL_BATCH" }).batches[0].cost?.amount, "0");
  });
  it("requires explicit date formats and refuses conflicting dates", () => {
    assert.throws(() => convert({ bestBefore: "04/05/2027" }), /YYYY-MM-DD/);
    assert.equal(convert({ bestBefore: "04/05/2027" }, { dateFormat: "DMY" }).batches[0].printedExpiryDate, "2027-05-04");
    assert.throws(() => convert({ bestBefore: "2027-02-30" }), /expiry date/);
    assert.throws(() => convert({ useBy: "2027-01-30" }), /not both/);
    assert.throws(() => convert({ printedExpiryDate: "2027-01-31" }), /separate/);
  });
  it("keeps supplier safety and allergen information unverified", () => {
    const product = csvProduct({ ...base, manufacturerOpeningInstructions: "Refrigerate", openingLifeHours: "24", openingRuleEvidence: "Supplier sheet", allergens: "Milk;Soy" });
    assert.equal(product.openingRuleVerification, "UNVERIFIED"); assert.equal(product.allergenVerification, "UNVERIFIED");
    assert.equal(product.safetyEvidence, null); assert.deepEqual(product.allergens, ["Milk", "Soy"]);
  });
  it("converts inherited container capacity when a supplier uses another compatible unit", () => {
    const existing = csvProduct({ ...base, unit: "ML", quantityPerContainer: "1000" });
    assert.equal(csvProduct({ unit: "L" }, existing).quantityPerContainer, "1");
    assert.equal(csvProduct({ unit: "ML", quantityPerContainer: "500" }, existing).quantityPerContainer, "500");
    assert.throws(() => csvProduct({ unit: "KG" }, existing), /conflicts/);
  });
  it("refuses storage IDs outside this location or with incompatible storage types", () => {
    const storage: StorageOption[] = [{ id: storageId, name: "Pantry", type: "AMBIENT", quarantine: false }];
    assert.equal(csvStorage("pantry", "", storage, "AMBIENT", false), storageId);
    assert.throws(() => csvStorage(undefined, "unknown-id", storage, "AMBIENT", false));
    assert.throws(() => csvStorage("Pantry", "", storage, "CHILLED", false));
    assert.throws(() => csvStorage("Pantry", "", storage, "AMBIENT", true));
  });
  it("imports accepted or quarantined stock with no storage selected", () => {
    assert.equal(csvStorage(undefined, "", [], "AMBIENT", false), null);
    for (const disposition of ["ACCEPTED", "QUARANTINED"]) {
      const values = { ...base, disposition, dispositionReason: "Staff will sort this delivery" };
      const input = csvRegistrationRow(values, { ...defaults, storageLocationId: "" }, locationId, csvProduct(values), { ...refs, storageId: null, quarantineId: null });
      assert.equal(input.batches[0].storageLocationId, null);
      assert.equal(input.batches[0].quarantineStorageLocationId, null);
      assert.equal(input.batches[0].receivedContainerCount, 10);
    }
  });
  it("uses the manual registration checks for expired, unchecked and chilled stock", () => {
    const safety = { ...csvProduct(base), openingLifeHours: null, safetyVerifiedAt: null, minimumDeliveryTemperature: null, maximumDeliveryTemperature: null };
    const context = { canManage: true } as InventoryContext, batch = convert().batches[0], now = new Date("2026-12-07T10:00:00Z");
    assert.throws(() => stockVerification(safety, { ...batch, packagingCondition: "UNKNOWN" }, new Date("2027-02-01"), context, now), /packaging/);
    assert.throws(() => stockVerification(safety, { ...batch, dateType: "USE_BY" }, new Date("2026-12-01"), context, now), /Expired/);
    assert.throws(() => stockVerification({ ...safety, storageType: "CHILLED" }, batch, new Date("2027-02-01"), context, now), /temperature/);
  });
  it("converts the downloadable template to real packaged and bulk registrations", () => {
    const table = readStockCsv(readFileSync("public/stock-import-template.csv", "utf8")), mapping = detectCsvMapping(table.headers);
    const inputs = table.rows.map((row) => { const v = csvValues(table, mapping, row); return csvRegistrationRow(v, defaults, locationId, csvProduct(v), refs); });
    assert.equal(inputs.length, 2); assert.equal(inputs[0].batches[0].trackingMode, "PACKAGED");
    assert.equal(inputs[1].batches[0].trackingMode, "BULK"); assert.equal(inputs[1].batches[0].acceptedQuantity, "10");
  });
});
