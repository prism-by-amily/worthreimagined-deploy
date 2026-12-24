import "server-only";
import { createHash } from "node:crypto";
import { getDb } from "@/lib/db";
import { normaliseName, batchQuantities, unitInfo, Decimal } from "./quantities";
import { productDto } from "./catalogue";
import { locationContext, type InventoryContext } from "./context";
import { InventoryError } from "./errors";
import { printedDeadline } from "./deadlines";
import { batchCosts } from "./costs";
import { stockVerification } from "./stock-checks";
import { registerStock } from "./register-stock";
import { object, parseRegistration, text, uuid, choice } from "./validation";
import { csvFields, csvProduct, csvRegistrationRow, csvStorage, csvValues, readStockCsv, validateCsvMapping, type CsvDefaults, type CsvImportRequest, type CsvMapping, type CsvPreview } from "./csv-import";
import { fileMismatches, similarKey } from "@/lib/suppliers/suppliers";
import type { RegistrationInput, RegistrationResult } from "./types";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export function parseCsvImportRequest(value: unknown): CsvImportRequest {
  const v = object(value, ["action", "expectedLocationId", "csv", "mapping", "defaults", "reviewToken", "deliveryChecked"]);
  const d = object(v.defaults, ["supplierId", "expectedDeliveryId", "receivedAt", "storageLocationId", "quarantineStorageLocationId", "packagingCondition", "dateFormat"]);
  if (typeof v.csv !== "string") throw new InventoryError(422, "Upload a CSV file.");
  if (!d.supplierId) throw new InventoryError(422, "Choose the supplier who made this delivery.");
  const mapping = object(v.mapping, Object.keys(csvFields)) as CsvMapping;
  const defaults: CsvDefaults = {
    supplierId: uuid(d.supplierId, "supplier"), expectedDeliveryId: d.expectedDeliveryId ? uuid(d.expectedDeliveryId, "expected delivery") : "", receivedAt: text(d.receivedAt, "received time", 50) ?? "",
    storageLocationId: d.storageLocationId ? uuid(d.storageLocationId, "storage") : "",
    quarantineStorageLocationId: d.quarantineStorageLocationId ? uuid(d.quarantineStorageLocationId, "quarantine storage") : "",
    packagingCondition: choice(d.packagingCondition, ["UNKNOWN", "INTACT", "DAMAGED", "OPENED"], "packaging condition"),
    dateFormat: choice(d.dateFormat, ["ISO", "DMY"], "date format"),
  };
  if (v.deliveryChecked !== undefined && typeof v.deliveryChecked !== "boolean") throw new InventoryError(422, "Confirm the delivery checks.");
  return { action: choice(v.action, ["preview", "import"], "import action"), expectedLocationId: uuid(v.expectedLocationId, "restaurant"),
    csv: v.csv, mapping, defaults, reviewToken: text(v.reviewToken, "preview token", 64) ?? undefined, deliveryChecked: v.deliveryChecked === true };
}

async function previousImport(context: InventoryContext, key: string): Promise<RegistrationResult | null> {
  const db = getDb();
  const prior = await db.stockRegistrationRequest.findUnique({ where: { organisationId_restaurantLocationId_key: { organisationId: context.organisationId, restaurantLocationId: context.locationId, key } }, include: { receipt: { select: { recordedAt: true, supplier: { select: { id: true, name: true } } } } } });
  if (!prior) return null;
  const [batches, containerCount] = await Promise.all([
    db.inventoryBatch.findMany({ where: { receiptId: prior.receiptId, organisationId: context.organisationId, restaurantLocationId: context.locationId }, select: { id: true, internalCode: true }, orderBy: { createdAt: "asc" } }),
    db.inventoryContainer.count({ where: { batch: { receiptId: prior.receiptId }, organisationId: context.organisationId, restaurantLocationId: context.locationId } }),
  ]);
  return { receiptId: prior.receiptId, batchIds: batches.map((b) => b.id), batchCodes: batches.map((b) => b.internalCode), containerCount, replayed: true,
    ...(context.canManage && { original: { supplier: prior.receipt.supplier, recordedAt: prior.receipt.recordedAt.toISOString() } }) };
}

export async function importStock(context: InventoryContext, request: CsvImportRequest): Promise<{ preview: CsvPreview } | { result: RegistrationResult }> {
  const fresh = await locationContext(context.userId, context.locationId);
  if (!fresh.canRegisterStock) throw new InventoryError(403, "You no longer have permission to register stock here.");
  if (request.expectedLocationId !== fresh.locationId || fresh.organisationId !== context.organisationId) throw new InventoryError(409, "The restaurant changed. Upload the CSV again for the selected restaurant.");
  const table = readStockCsv(request.csv);
  validateCsvMapping(table, request.mapping);
  // Deduplicate parsed contents independently of filename, BOM and line endings.
  const key = `csv_${hash(JSON.stringify(table))}`;
  const prior = await previousImport(fresh, key);
  if (prior) return { result: prior };
  const values = table.rows.map((row) => csvValues(table, request.mapping, row));
  const db = getDb();
  const [products, supplier, storage] = await Promise.all([
    db.product.findMany({ where: { organisationId: fresh.organisationId, archivedAt: null, OR: [
      { barcode: { in: values.map((v) => v.barcode || "").filter(Boolean) } },
      { normalisedName: { in: values.map((v) => v.productName ? normaliseName(v.productName) : "").filter(Boolean) } },
    ] } }),
    db.supplier.findFirst({ where: { id: request.defaults.supplierId, organisationId: fresh.organisationId, archivedAt: null }, select: { id: true, name: true, accountReference: true } }),
    db.storageLocation.findMany({ where: { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId, archivedAt: null } }),
  ]);
  if (!supplier) throw new InventoryError(404, "That supplier isn’t in your list any more. Choose again.");
  const preview: CsvPreview = { items: [], errors: [], warnings: [] };
  const names = [...new Map(values.flatMap((v) => v.supplierName ? [[similarKey(v.supplierName), v.supplierName] as const] : [])).values()];
  if (names.length > 1) preview.errors.push({ row: 0, message: `This file names more than one supplier: ${names.join(", ")}. Upload one file for each supplier.` });
  let payload: RegistrationInput | undefined;
  let receiptSignature: string | undefined;
  const warnings = new Set<string>(names.length > 1 ? [] : fileMismatches(supplier, { names, accounts: values.flatMap((v) => v.supplierAccount ? [v.supplierAccount] : []) }));
  for (const [index, v] of values.entries()) {
    try {
      const candidates = v.barcode ? products.filter((p) => p.barcode === v.barcode) : products.filter((p) => p.normalisedName === normaliseName(v.productName || "") && (!v.brand || normaliseName(p.brand || "") === normaliseName(v.brand)));
      if (candidates.length > 1) throw new InventoryError(422, "Multiple catalogue products match. Include a unique barcode in this row.");
      const existing = candidates[0];
      const draft = csvProduct(v, existing ? productDto(existing) : undefined);
      if (existing && (existing.trackingMode !== draft.trackingMode || unitInfo(existing.unit).base !== unitInfo(draft.unit).base || existing.storageType !== draft.storageType)) throw new InventoryError(422, "The tracking mode, measurement dimension or storage type conflicts with the matched catalogue product.");
      const input = csvRegistrationRow(v, request.defaults, fresh.locationId, draft, {
        product: existing ? { id: existing.id, draft: productDto(existing) } : undefined, supplier: { id: supplier.id },
        storageId: csvStorage(v.storageName, request.defaults.storageLocationId, storage, draft.storageType, false),
        quarantineId: csvStorage(v.quarantineStorageName, request.defaults.quarantineStorageLocationId, storage, draft.storageType, true),
      });
      const batch = input.batches[0], now = new Date();
      if (new Date(input.receivedAt).getTime() > now.getTime() + 300000) throw new InventoryError(422, "Received time cannot be in the future.");
      const deadline = printedDeadline(batch.printedExpiryDate, fresh.timeZone);
      if (batch.dateType === "USE_BY" && deadline && batchQuantities(batch).accepted.gt(0) && new Date(input.receivedAt) >= deadline) throw new InventoryError(422, "Stock received after its use-by deadline cannot be accepted.");
      const flags = stockVerification(existing ?? { ...draft, openingLifeHours: draft.openingLifeHours ? new Decimal(draft.openingLifeHours) : null,
        safetyVerifiedAt: null, safetyEvidence: null, minimumDeliveryTemperature: null, maximumDeliveryTemperature: null }, batch, deadline, fresh, now);
      if (flags.includes("OPENING_RULE_UNVERIFIED")) warnings.add("Some products have unverified opening instructions.");
      if (flags.includes("ALLERGENS_UNVERIFIED")) warnings.add("A file can’t confirm allergens. Check each label on the Allergens page before offering this food.");
      if (!existing) warnings.add("New products will be added to the catalogue. Supplier data is recorded as unverified.");
      const signature = JSON.stringify([input.receivedAt, input.invoiceReference, input.notes]);
      if (receiptSignature && signature !== receiptSignature) throw new InventoryError(422, "Each file must contain one delivery with the same received time, invoice reference and delivery notes on every row.");
      receiptSignature = signature;
      if (payload) payload.batches.push(batch); else payload = input;
      const q = batchQuantities(batch);
      preview.items.push({ row: index + 2, product: existing?.name ?? draft.name, quantity: q.received.toFixed(), unit: q.unit,
        date: batch.printedExpiryDate, dateType: batch.dateType, batchNumber: batch.manufacturerBatchNumber,
        accepted: q.accepted.toFixed(), rejected: q.rejected.toFixed(), quarantined: q.quarantined.toFixed(),
        storage: storage.find((s) => s.id === batch.storageLocationId)?.name ?? storage.find((s) => s.id === batch.quarantineStorageLocationId)?.name ?? null,
        totalCost: batchCosts(batch).total?.toFixed() ?? null, currency: fresh.currency,
        supplier: supplier.name, match: existing ? "Existing product" : "New product" });
    } catch (error) {
      if (!(error instanceof InventoryError)) throw error;
      preview.errors.push({ row: index + 2, message: error.message });
    }
  }
  if (payload && !preview.errors.length) {
    try { payload = parseRegistration({ ...payload, expectedDeliveryId: request.defaults.expectedDeliveryId }); }
    catch (error) { if (!(error instanceof InventoryError)) throw error; preview.errors.push({ row: 0, message: error.message }); }
  }
  preview.warnings = [...warnings];
  if (!preview.errors.length && payload) preview.reviewToken = hash(JSON.stringify(payload));
  if (request.action === "preview") return { preview };
  if (!payload || preview.errors.length) throw new InventoryError(422, "Fix the highlighted rows and preview the file again.", Object.fromEntries(preview.errors.map((e) => [`Row ${e.row || "all"}`, e.message])));
  if (!request.deliveryChecked) throw new InventoryError(422, "Confirm that you checked the delivery before importing.");
  if (!request.reviewToken || request.reviewToken !== preview.reviewToken) throw new InventoryError(409, "The import details or catalogue changed. Preview the file again before importing.");
  try { return { result: await registerStock(fresh, payload, key) }; }
  catch (error) {
    const concurrent = await previousImport(fresh, key);
    if (concurrent) return { result: concurrent };
    throw error;
  }
}
