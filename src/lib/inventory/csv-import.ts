import { Temporal } from "@js-temporal/polyfill";
import { InventoryError } from "./errors";
import { Decimal, unitInfo } from "./quantities";
import { choice, parseProduct, parseRegistration } from "./validation";
import type { BatchInput, ProductDraft, ReferenceOrDraft, RegistrationInput, StorageOption, SupplierDraft } from "./types";

export const CSV_MAX_BYTES = 100_000;
export const CSV_MAX_ROWS = 20;
export const csvFields = {
  productName: ["Product name", "product", "name", "description", "item description", "item name"],
  barcode: ["Barcode", "ean", "gtin"], brand: ["Brand"], categoryName: ["Category"],
  trackingMode: ["Tracking mode", "tracking", "stock type"], unit: ["Unit", "uom", "measurement unit"],
  quantity: ["Quantity", "qty", "quantity received", "received quantity", "container count", "containers received"],
  quantityPerContainer: ["Quantity per container", "container size", "pack size", "bottle size"],
  unitsPerCase: ["Units per case", "containers per case", "bottles per case"],
  manufacturerBatchNumber: ["Batch number", "lot", "lot number", "manufacturer batch number", "batch"],
  missingBatchReason: ["Missing batch reason"],
  dateType: ["Date type", "expiry type"], printedExpiryDate: ["Expiry date", "printed expiry date", "expiration date"],
  useBy: ["Use by", "use by date"], bestBefore: ["Best before", "best before date"], missingDateReason: ["Missing date reason"],
  storageType: ["Storage type", "required storage"], storageName: ["Storage location", "storage name"],
  quarantineStorageName: ["Quarantine storage", "quarantine storage name"],
  packagingType: ["Packaging type", "packaging"], storageInstructions: ["Storage instructions"],
  packagingCondition: ["Packaging condition"], deliveryTemperature: ["Delivery temperature", "temperature"],
  disposition: ["Disposition", "acceptance", "delivery acceptance"],
  accepted: ["Accepted quantity", "accepted", "accepted containers"], rejected: ["Rejected quantity", "rejected", "rejected containers"],
  quarantined: ["Quarantined quantity", "quarantined", "quarantined containers"],
  dispositionReason: ["Disposition reason", "rejection reason", "quarantine reason"], qualityReviewNote: ["Quality review note"],
  quantityQuality: ["Quantity quality"], price: ["Purchase price", "price", "unit price", "cost"],
  costBasis: ["Price basis", "cost basis"], currency: ["Currency"],
  supplierName: ["Supplier", "supplier name", "vendor"], supplierAccount: ["Supplier account", "account reference"],
  supplierEmail: ["Supplier email"], supplierPhone: ["Supplier phone"], invoiceReference: ["Invoice reference", "invoice", "invoice number", "delivery note"],
  receivedAt: ["Received at", "received date", "delivery date"], notes: ["Notes", "delivery notes"],
  manufacturerOpeningInstructions: ["Opening instructions", "manufacturer opening instructions"],
  openingLifeHours: ["Opening life hours", "shelf life after opening hours"],
  afterOpeningStorageType: ["Storage after opening", "after opening storage type"],
  afterOpeningStorageInstructions: ["Storage instructions after opening"], openingRuleEvidence: ["Opening rule evidence"],
  allergens: ["Allergens", "allergen information"], minimumStockLevel: ["Minimum stock level"],
} as const;
export type CsvField = keyof typeof csvFields;
export type CsvMapping = Partial<Record<CsvField, string>>;
export type CsvTable = { headers: string[]; rows: string[][] };
export type CsvDefaults = {
  supplierName: string; receivedAt: string; storageLocationId: string; quarantineStorageLocationId: string;
  packagingCondition: BatchInput["packagingCondition"]; dateFormat: "ISO" | "DMY";
};
export type CsvImportRequest = { action: "preview" | "import"; expectedLocationId: string; csv: string; mapping: CsvMapping; defaults: CsvDefaults; reviewToken?: string; deliveryChecked?: boolean };
export type CsvPreviewItem = { row: number; product: string; quantity: string; unit: string; date: string | null; dateType: BatchInput["dateType"]; batchNumber: string | null; accepted: string; rejected: string; quarantined: string; storage: string | null; totalCost: string | null; currency: string; supplier: string; match: "Existing product" | "New product" };
export type CsvPreview = { items: CsvPreviewItem[]; errors: { row: number; message: string }[]; warnings: string[]; reviewToken?: string };

const normalise = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9]/g, "");

// CSV records may contain delimiters, escaped quotes and newlines inside quoted fields.
function records(source: string, delimiter: string): string[][] {
  const result: string[][] = [];
  let row: string[] = [], value = "", quoted = false, closed = false;
  const cell = () => { row.push(value.trim()); value = ""; closed = false; if (row.length > 64) throw new InventoryError(422, "Use at most 64 columns per CSV."); };
  const record = () => { cell(); if (row.some(Boolean)) result.push(row); row = []; if (result.length > CSV_MAX_ROWS + 1) throw new InventoryError(422, `Upload at most ${CSV_MAX_ROWS} stock rows at a time.`); };
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c === '"') { if (source[i + 1] === '"') { value += '"'; i++; } else { quoted = false; closed = true; } }
      else value += c;
    } else if (c === delimiter) cell();
    else if (c === "\r" || c === "\n") { record(); if (c === "\r" && source[i + 1] === "\n") i++; }
    else if (c === '"' && value === "" && !closed) quoted = true;
    else if (closed || c === '"') throw new InventoryError(422, "Malformed CSV quotes. Quote whole fields and escape embedded quotes with two quotes.");
    else value += c;
  }
  if (quoted) throw new InventoryError(422, "The CSV contains an unclosed quoted field.");
  if (row.length || value || closed) record();
  return result;
}

export function readStockCsv(csv: string): CsvTable {
  if (new TextEncoder().encode(csv).length > CSV_MAX_BYTES) throw new InventoryError(413, "Upload a CSV smaller than 100 KB.");
  const source = csv.replace(/^\uFEFF/, "");
  if (!source.trim() || source.includes("\0")) throw new InventoryError(422, "Upload a non-empty UTF-8 CSV file.");
  // Count delimiters outside quotes in the first record only.
  const counts = new Map([[",", 0], [";", 0], ["\t", 0]]);
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === '"') { if (quoted && source[i + 1] === '"') i++; else quoted = !quoted; }
    else if (!quoted && (c === "\r" || c === "\n")) break;
    else if (!quoted && counts.has(c)) counts.set(c, counts.get(c)! + 1);
  }
  const delimiter = [...counts].sort((a, b) => b[1] - a[1])[0][0];
  const [headers, ...rows] = records(source, delimiter);
  if (!headers || !rows.length) throw new InventoryError(422, "Include a header row and at least one stock row.");
  if (headers.some((h) => !h || h.length > 100) || new Set(headers.map(normalise)).size !== headers.length) throw new InventoryError(422, "CSV headers must be unique, non-empty and at most 100 characters.");
  rows.forEach((row, index) => { if (row.length !== headers.length) throw new InventoryError(422, `Row ${index + 2} has ${row.length} columns; the header has ${headers.length}.`); });
  return { headers, rows };
}

export function detectCsvMapping(headers: string[]): CsvMapping {
  const mapping: CsvMapping = {};
  for (const [field, aliases] of Object.entries(csvFields)) {
    const matches = headers.filter((h) => aliases.some((a) => normalise(a) === normalise(h)) || normalise(field) === normalise(h));
    if (matches.length === 1) mapping[field as CsvField] = matches[0];
  }
  return mapping;
}

export function validateCsvMapping(table: CsvTable, mapping: CsvMapping) {
  const used = new Set<string>();
  for (const [field, column] of Object.entries(mapping)) {
    if (!(field in csvFields) || typeof column !== "string" || (column && !table.headers.includes(column))) throw new InventoryError(422, "Choose valid CSV columns for the field mapping.");
    if (column && used.has(column)) throw new InventoryError(422, `Column “${column}” is mapped more than once.`);
    if (column) used.add(column);
  }
}

export function csvValues(table: CsvTable, mapping: CsvMapping, row: string[]): Partial<Record<CsvField, string>> {
  return Object.fromEntries(Object.entries(mapping).filter(([, column]) => column).map(([field, column]) => [field, row[table.headers.indexOf(column!)]]));
}
type Values = ReturnType<typeof csvValues>;
export type CsvRowReferences = { product?: { id: string; draft: ProductDraft }; supplier: ReferenceOrDraft<SupplierDraft>; storageId: string | null; quarantineId: string | null };

function enumValue(value: string, aliases: Record<string, string> = {}) { return aliases[normalise(value)] ?? value.trim().toUpperCase().replace(/[ -]+/g, "_"); }
function calendarDate(value: string, format: CsvDefaults["dateFormat"]) {
  if (!value) return null;
  let result = value;
  if (format === "DMY" && /^\d{2}\/\d{2}\/\d{4}$/.test(value)) result = `${value.slice(6)}-${value.slice(3, 5)}-${value.slice(0, 2)}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result)) throw new InventoryError(422, "Use YYYY-MM-DD dates, or choose DD/MM/YYYY for this file.");
  try { return Temporal.PlainDate.from(result, { overflow: "reject" }).toString(); } catch { throw new InventoryError(422, "Check the expiry date."); }
}

export function csvProduct(values: Values, existing?: ProductDraft): ProductDraft {
  const mode = values.trackingMode ? enumValue(values.trackingMode, { packaged: "PACKAGED", individualcontainers: "PACKAGED", bulk: "BULK", loose: "BULK" }) : existing?.trackingMode;
  const unit = choice(values.unit ? enumValue(values.unit, { grams: "G", gram: "G", kilograms: "KG", kilogram: "KG", litres: "L", litre: "L", liters: "L", millilitres: "ML", pieces: "EACH", pcs: "EACH", piece: "EACH" }) : existing?.unit, ["G", "KG", "ML", "L", "EACH"], "measurement unit");
  if (mode !== "PACKAGED" && mode !== "BULK") throw new InventoryError(422, "Provide a tracking mode: PACKAGED or BULK.");
  if (existing && unitInfo(existing.unit).base !== unitInfo(unit).base) throw new InventoryError(422, "The measurement unit conflicts with the catalogue product.");
  const inheritedCapacity = existing?.quantityPerContainer
    ? new Decimal(existing.quantityPerContainer).mul(unitInfo(existing.unit).factor).div(unitInfo(unit).factor).toFixed() : null;
  const opening = values.manufacturerOpeningInstructions || values.openingLifeHours || values.openingRuleEvidence;
  return parseProduct({
    name: values.productName || existing?.name, barcode: values.barcode || existing?.barcode,
    brand: values.brand || existing?.brand, categoryName: values.categoryName, packagingType: values.packagingType,
    trackingMode: mode, unit, quantityPerContainer: mode === "PACKAGED" ? values.quantityPerContainer || inheritedCapacity : null,
    storageType: values.storageType ? enumValue(values.storageType, { refrigerated: "CHILLED", fridge: "CHILLED", freezer: "FROZEN", dry: "AMBIENT" }) : existing?.storageType,
    storageInstructions: values.storageInstructions,
    manufacturerOpeningInstructions: values.manufacturerOpeningInstructions, openingLifeHours: values.openingLifeHours,
    afterOpeningStorageType: values.afterOpeningStorageType ? enumValue(values.afterOpeningStorageType) : null,
    afterOpeningStorageInstructions: values.afterOpeningStorageInstructions, openingRuleEvidence: values.openingRuleEvidence,
    openingRuleVerification: opening ? "UNVERIFIED" : "UNKNOWN",
    allergens: values.allergens ? values.allergens.split(/[;|]/).map((a) => a.trim()).filter(Boolean) : null,
    allergenVerification: values.allergens ? "UNVERIFIED" : "UNKNOWN", minimumStockLevel: values.minimumStockLevel,
    // Supplier CSV data never establishes staff safety verification.
    temperatureCheckRequired: existing?.temperatureCheckRequired ?? false,
  });
}

export function csvRegistrationRow(values: Values, defaults: CsvDefaults, locationId: string, product: ProductDraft, refs: CsvRowReferences): RegistrationInput {
  const packaged = product.trackingMode === "PACKAGED";
  const amount = (value: string | undefined, required = false) => {
    if (!value && !required) return new Decimal(0);
    if (!value || !/^\d+(\.\d+)?$/.test(value)) throw new InventoryError(422, "Quantities must be non-negative decimals without a thousands separator.");
    return new Decimal(value);
  };
  const factor = amount(values.unitsPerCase || "1", true);
  if (!factor.eq(1) && !packaged) throw new InventoryError(422, "Units per case applies only to packaged stock.");
  if (!factor.isInteger() || factor.lt(1)) throw new InventoryError(422, "Units per case must be a positive whole number.");
  const received = amount(values.quantity, true).mul(factor);
  const disposition = enumValue(values.disposition || "ACCEPTED");
  if (!["ACCEPTED", "REJECTED", "QUARANTINED", "PARTIAL"].includes(disposition)) throw new InventoryError(422, "Choose ACCEPTED, REJECTED, QUARANTINED or PARTIAL for disposition.");
  const split = Boolean(values.accepted || values.rejected || values.quarantined);
  if (!split && disposition === "PARTIAL") throw new InventoryError(422, "Partial deliveries need accepted, rejected and quarantined quantities.");
  const accepted = split ? amount(values.accepted).mul(factor) : disposition === "ACCEPTED" ? received : new Decimal(0);
  const rejected = split ? amount(values.rejected).mul(factor) : disposition === "REJECTED" ? received : new Decimal(0);
  const quarantined = split ? amount(values.quarantined).mul(factor) : disposition === "QUARANTINED" ? received : new Decimal(0);
  if (values.useBy && values.bestBefore) throw new InventoryError(422, "Specify a use-by date or a best-before date for a batch, not both.");
  if ((values.useBy || values.bestBefore) && (values.printedExpiryDate || values.dateType)) throw new InventoryError(422, "Use separate Use by/Best before columns, or Expiry date plus Date type.");
  const dateType = values.useBy ? "USE_BY" : values.bestBefore ? "BEST_BEFORE" : enumValue(values.dateType || "UNKNOWN");
  const date = calendarDate(values.useBy || values.bestBefore || values.printedExpiryDate || "", defaults.dateFormat);
  const receivedAt = values.receivedAt || defaults.receivedAt;
  const costBasis = values.costBasis ? enumValue(values.costBasis, { perbottle: "PER_CONTAINER", percontainer: "PER_CONTAINER", perunit: "PER_UNIT", total: "TOTAL_BATCH", totalbatch: "TOTAL_BATCH" }) : "";
  if (values.price && !costBasis) throw new InventoryError(422, "A purchase price needs a price basis: PER_CONTAINER, PER_UNIT or TOTAL_BATCH.");
  const input = parseRegistration({
    expectedLocationId: locationId, supplier: refs.supplier, receivedAt,
    invoiceReference: values.invoiceReference || null, notes: values.notes || null,
    batches: [{ product: refs.product ? { id: refs.product.id } : { draft: product }, trackingMode: product.trackingMode, unit: product.unit,
      quantityPerContainer: product.quantityPerContainer, manufacturerBatchNumber: values.manufacturerBatchNumber || null,
      missingBatchReason: values.missingBatchReason || null, quantityQuality: enumValue(values.quantityQuality || "ESTIMATED"),
      receivedContainerCount: packaged ? received.toNumber() : null, acceptedContainerCount: packaged ? accepted.toNumber() : null,
      rejectedContainerCount: packaged ? rejected.toNumber() : null, quarantinedContainerCount: packaged ? quarantined.toNumber() : null,
      receivedQuantity: packaged ? null : received.toFixed(), acceptedQuantity: packaged ? null : accepted.toFixed(),
      rejectedQuantity: packaged ? null : rejected.toFixed(), quarantinedQuantity: packaged ? null : quarantined.toFixed(),
      dateType, printedExpiryDate: date, missingDateReason: values.missingDateReason || null,
      storageLocationId: refs.storageId, quarantineStorageLocationId: refs.quarantineId,
      packagingCondition: enumValue(values.packagingCondition || defaults.packagingCondition), deliveryTemperature: values.deliveryTemperature || null,
      dispositionReason: values.dispositionReason || null, qualityReviewNote: values.qualityReviewNote || null,
      cost: values.price ? { basis: costBasis, amount: values.price, currency: values.currency || "GBP" } : null,
    }],
  });
  return input;
}

export function csvStorage(name: string | undefined, fallback: string, storage: StorageOption[], type: ProductDraft["storageType"], quarantine: boolean): string | null {
  const matches = name ? storage.filter((s) => s.name.toLowerCase() === name.trim().toLowerCase()) : storage.filter((s) => s.id === fallback);
  if (!name && !fallback) return null;
  if (matches.length !== 1 || matches[0].type !== type || matches[0].quarantine !== quarantine) throw new InventoryError(422, `Choose compatible ${quarantine ? "quarantine" : "accepted-stock"} storage for ${type.toLowerCase()} stock.`);
  return matches[0].id;
}
