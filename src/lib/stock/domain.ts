import { Temporal } from "@js-temporal/polyfill";
import { Decimal } from "@/lib/inventory/quantities";
import { InventoryError } from "@/lib/inventory/errors";
import { uuid } from "@/lib/inventory/validation";
import { isIncreaseReason } from "./count-entry";

export const movementTypes = ["PURCHASE_RECEIPT", "CONSUMPTION", "WASTAGE", "DONATION", "SALE", "TRANSFER_IN", "TRANSFER_OUT", "ADJUSTMENT_IN", "ADJUSTMENT_OUT", "EXPIRY", "STOCK_RECONCILIATION"] as const;
export type MovementType = typeof movementTypes[number];
export type StockUnit = "G" | "KG" | "ML" | "L" | "EACH";
export const incomingTypes: readonly string[] = ["PURCHASE_RECEIPT", "TRANSFER_IN", "ADJUSTMENT_IN"];
export const outgoingTypes: readonly string[] = ["WASTAGE", "DONATION", "SALE", "TRANSFER_OUT", "ADJUSTMENT_OUT", "EXPIRY"];
export const label = (value: string) => value.toLowerCase().replaceAll("_", " ");
export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new InventoryError(422, "Send an object.");
  return value as Record<string, unknown>;
}
export function only(v: Record<string, unknown>, keys: string[]) {
  if (Object.keys(v).some(key => !keys.includes(key))) throw new InventoryError(422, "Unexpected input fields.");
}
export function stockQuantity(value: unknown, unit?: string) {
  if (typeof value !== "string" || !/^\d{1,14}(?:\.\d{1,6})?$/.test(value)) throw new InventoryError(422, "Enter a non-negative quantity with at most six decimal places.");
  const q = new Decimal(value);
  if (unit === "EACH" && !q.isInteger()) throw new InventoryError(422, "Pieces must be whole quantities.");
  return q;
}
export function notes(value: unknown) {
  if (typeof value !== "string" || value.trim().length > 1000) throw new InventoryError(422, "Notes must be at most 1,000 characters.");
  return value.trim();
}
export function instant(value: unknown) {
  try { return new Date(Temporal.Instant.from(String(value)).epochMilliseconds); }
  catch { throw new InventoryError(422, "Use an ISO timestamp including its time zone."); }
}
export function revision(value: unknown) {
  if (!Number.isSafeInteger(value) || Number(value) < 1) throw new InventoryError(422, "Supply the current revision.");
  return Number(value);
}
export function parseMovement(value: unknown) {
  const v = object(value);
  only(v, ["expectedLocationId", "requestKey", "batchId", "containerId", "bucket", "type", "quantity", "unit", "occurredAt", "referenceId", "notes", "expectedRevision", "compensatesMovementId"]);
  if (!movementTypes.includes(v.type as MovementType) || ["PURCHASE_RECEIPT", "STOCK_RECONCILIATION"].includes(String(v.type))) throw new InventoryError(422, "Use Add stock for receipts and approved stock checks for reconciliation.");
  if (!["G", "KG", "ML", "L", "EACH"].includes(String(v.unit))) throw new InventoryError(422, "Choose a valid measurement unit.");
  if (!["AVAILABLE", "QUARANTINED"].includes(String(v.bucket))) throw new InventoryError(422, "Choose available or quarantined stock.");
  if (!Number.isSafeInteger(v.expectedRevision) || Number(v.expectedRevision) < 0) throw new InventoryError(422, "Reload the stock balance before recording a movement.");
  const q = stockQuantity(v.quantity, String(v.unit));
  if (!q.gt(0)) throw new InventoryError(422, "Movement quantity must be positive.");
  if (typeof v.referenceId !== "string" || !v.referenceId.trim() || v.referenceId.trim().length > 150) throw new InventoryError(422, "Add a reference of at most 150 characters.");
  return { expectedLocationId: uuid(v.expectedLocationId, "restaurant"), requestKey: uuid(v.requestKey, "request"), batchId: uuid(v.batchId, "batch"), containerId: v.containerId ? uuid(v.containerId, "container") : null, bucket: v.bucket as "AVAILABLE" | "QUARANTINED", type: v.type as MovementType, quantity: q.toFixed(), unit: v.unit as StockUnit, occurredAt: instant(v.occurredAt).toISOString(), referenceId: v.referenceId.trim(), notes: notes(v.notes), expectedRevision: Number(v.expectedRevision), compensatesMovementId: v.compensatesMovementId ? uuid(v.compensatesMovementId, "movement") : null };
}
export type MovementInput = ReturnType<typeof parseMovement>;
export function parseCreate(value: unknown) {
  const v = object(value); only(v, ["expectedLocationId", "requestKey", "productIds", "notes"]);
  if (!Array.isArray(v.productIds) || !v.productIds.length || v.productIds.length > 50) throw new InventoryError(422, "Choose between 1 and 50 ingredients.");
  const productIds = v.productIds.map(id => uuid(id, "ingredient")).sort();
  if (new Set(productIds).size !== productIds.length) throw new InventoryError(422, "Choose each ingredient once.");
  return { expectedLocationId: uuid(v.expectedLocationId, "restaurant"), requestKey: uuid(v.requestKey, "request"), productIds, notes: notes(v.notes) };
}
export type CreateInput = ReturnType<typeof parseCreate>;
export function parseReconciliation(value: unknown) {
  const v = object(value); only(v, ["expectedLocationId", "requestKey", "expectedRevision", "action", "items", "notes"]);
  if (!["SAVE", "SUBMIT", "APPROVE", "CANCEL"].includes(String(v.action))) throw new InventoryError(422, "Choose a valid stock check action.");
  if (!Array.isArray(v.items) || v.items.length > 1000) throw new InventoryError(422, "Send up to 1,000 stock counts.");
  const items = v.items.map(value => {
    const item = object(value); only(item, ["id", "actualQuantity", "increaseReason"]);
    const { increaseReason = null } = item;
    if (increaseReason !== null && !isIncreaseReason(increaseReason)) throw new InventoryError(422, "Choose a valid reason for a higher count.");
    return { id: uuid(item.id, "count"), actualQuantity: item.actualQuantity === null ? null : stockQuantity(item.actualQuantity).toFixed(), ...(increaseReason ? { increaseReason } : {}) };
  }).sort((a,b) => a.id.localeCompare(b.id));
  if (new Set(items.map(i => i.id)).size !== items.length) throw new InventoryError(422, "Duplicate stock count.");
  return { expectedLocationId: uuid(v.expectedLocationId, "restaurant"), requestKey: uuid(v.requestKey, "request"), expectedRevision: revision(v.expectedRevision), action: v.action as "SAVE" | "SUBMIT" | "APPROVE" | "CANCEL", items, notes: notes(v.notes) };
}
export type ReconciliationInput = ReturnType<typeof parseReconciliation>;

export type CalculationMovement = { id?: string; compensatesMovementId?: string | null; transactionType: MovementType; quantity: string; unit: string; occurredAt: Date; recordedAt: Date; fromBucket: string; toBucket: string };
export function calculateConsumption(input: { opening: string; closing: string; unit: string; startAt: Date; endAt: Date; movements: CalculationMovement[]; timeZone: string }) {
  const durationSeconds = Math.round((input.endAt.getTime() - input.startAt.getTime()) / 1000);
  if (durationSeconds <= 0 || durationSeconds > 2147483647) throw new InventoryError(422, "Stock check periods must be positive and within the supported duration.");
  let incoming = new Decimal(0), nonConsumption = new Decimal(0), direct = new Decimal(0), wastage = new Decimal(0), running = new Decimal(input.opening);
  let stockout = running.eq(0);
  const flags = new Set<string>();
  const retained = (bucket: string) => ["AVAILABLE", "QUARANTINED"].includes(bucket);
  const compensated = new Set(input.movements.flatMap(m => m.compensatesMovementId ? [m.compensatesMovementId, ...(m.id ? [m.id] : [])] : []));
  for (const m of [...input.movements].sort((a,b) => a.occurredAt.getTime() - b.occurredAt.getTime())) {
    if (m.id && compensated.has(m.id)) { flags.add("COMPENSATED_MOVEMENT"); continue; }
    if (m.occurredAt <= input.startAt || m.occurredAt > input.endAt || m.transactionType === "STOCK_RECONCILIATION") continue;
    if (m.unit !== input.unit) throw new InventoryError(422, "Ingredient measurement units are inconsistent.");
    const q = stockQuantity(m.quantity, m.unit);
    const enters = !retained(m.fromBucket) && retained(m.toBucket);
    const leaves = retained(m.fromBucket) && !retained(m.toBucket);
    if (incomingTypes.includes(m.transactionType) && enters) incoming = incoming.plus(q);
    else if (outgoingTypes.includes(m.transactionType) && leaves) {
      nonConsumption = nonConsumption.plus(q);
      if (["WASTAGE", "EXPIRY"].includes(m.transactionType)) wastage = wastage.plus(q);
    } else if (m.transactionType === "CONSUMPTION" && leaves) direct = direct.plus(q);
    else if (enters || leaves) flags.add("UNCLASSIFIED_MOVEMENT");
    if (m.transactionType.startsWith("ADJUSTMENT")) flags.add("STOCK_ADJUSTMENT");
    if (m.recordedAt.getTime() - m.occurredAt.getTime() > 60_000) flags.add("BACKDATED_TRANSACTION");
    running = enters ? running.plus(q) : leaves ? running.minus(q) : running;
    if (running.lte(0)) stockout = true;
    if (running.lt(0)) flags.add("INCONSISTENT_MOVEMENT_TIMELINE");
  }
  const total = new Decimal(input.opening).plus(incoming).minus(input.closing).minus(nonConsumption);
  const estimate = total.minus(direct);
  if (estimate.gt(0)) flags.add("UNEXPLAINED_DIFFERENCE_ESTIMATED");
  if (estimate.lt(0) || total.lt(0)) flags.add("NEGATIVE_CONSUMPTION");
  if (new Decimal(input.closing).eq(0)) stockout = true;
  if (stockout) flags.add("STOCKOUT");
  if (durationSeconds > 86400) flags.add("MULTI_DAY_OBSERVATION");
  const start = Temporal.Instant.from(input.startAt.toISOString()).toZonedDateTimeISO(input.timeZone);
  const end = Temporal.Instant.from(input.endAt.toISOString()).toZonedDateTimeISO(input.timeZone);
  const dayOfWeek = start.toPlainDate().equals(end.subtract({ milliseconds: 1 }).toPlainDate()) ? start.dayOfWeek : null;
  const review = ["NEGATIVE_CONSUMPTION", "UNCLASSIFIED_MOVEMENT", "INCONSISTENT_MOVEMENT_TIMELINE", "STOCK_ADJUSTMENT"].some(flag => flags.has(flag));
  return { incomingQuantity: incoming.toFixed(), nonConsumptionQuantity: nonConsumption.toFixed(), wastageQuantity: wastage.toFixed(), directlyRecordedQuantity: direct.toFixed(), estimatedConsumptionQuantity: estimate.toFixed(), totalConsumptionQuantity: total.toFixed(), durationSeconds, averageDailyConsumption: total.mul(86400).div(durationSeconds).toDecimalPlaces(6).toFixed(), dayOfWeek, stockout, qualityFlags: [...flags], dataQuality: review ? "NEEDS_REVIEW" as const : "ESTIMATED" as const };
}

// A period crossing a calendar bucket is returned separately, never spread into
// fabricated daily values. Amounts use decimals; chart conversion happens at render.
export function aggregateObservations<T extends { startAt: Date; endAt: Date; totalConsumptionQuantity: { toString(): string } | null; dataQuality: string; unit: string; productId: string }>(rows: T[], period: "daily" | "weekly" | "custom", timeZone: string) {
  const buckets = new Map<string, { productId: string; unit: string; period: string; quantity: string; observations: number }>();
  const unallocated: T[] = [];
  for (const row of rows) {
    if (row.dataQuality === "BASELINE" || row.dataQuality === "NEEDS_REVIEW" || row.totalConsumptionQuantity === null) { unallocated.push(row); continue; }
    const start = Temporal.Instant.from(row.startAt.toISOString()).toZonedDateTimeISO(timeZone).toPlainDate();
    const end = Temporal.Instant.from(new Date(row.endAt.getTime() - 1).toISOString()).toZonedDateTimeISO(timeZone).toPlainDate();
    const keyFor = (date: typeof start) => period === "weekly" ? date.subtract({ days: date.dayOfWeek - 1 }).toString() : date.toString();
    if (period !== "custom" && keyFor(start) !== keyFor(end)) { unallocated.push(row); continue; }
    const key = `${row.productId}/${row.unit}/${period === "custom" ? "custom" : keyFor(start)}`;
    const prior = buckets.get(key);
    buckets.set(key, { productId: row.productId, unit: row.unit, period: period === "custom" ? "custom" : keyFor(start), quantity: new Decimal(prior?.quantity ?? 0).plus(row.totalConsumptionQuantity.toString()).toFixed(), observations: (prior?.observations ?? 0) + 1 });
  }
  return { buckets: [...buckets.values()], unallocated };
}
