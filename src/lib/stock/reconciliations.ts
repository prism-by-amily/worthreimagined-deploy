import "server-only";
import { Decimal } from "@/lib/inventory/quantities";
import { InventoryError } from "@/lib/inventory/errors";
import type { InventoryContext } from "@/lib/inventory/context";
import type { Prisma } from "@/generated/prisma/client";
import { batchBalance, countRows, loadBatches, setCountBalance } from "./balances";
import { increaseReasons, isIncreaseReason, type IncreaseReason } from "./count-entry";
import { calculateConsumption, stockQuantity, type CreateInput, type ReconciliationInput } from "./domain";
import { hash, scope, stockTransaction } from "./transaction";

const details = { items: { include: { batch: { select: { productId: true, manufacturerBatchNumber: true, internalCode: true, storageLocationId: true, quarantineStorageLocationId: true, product: { select: { name: true, categoryId: true } } } } }, orderBy: { id: "asc" as const } } };
const recentEvents = { orderBy: { revision: "desc" as const }, take: 30 };
/** Reasons for higher counts are kept in the append-only audit events, with the counts they explain. */
function countReasons(events: { detail: Prisma.JsonValue }[]) {
  const reasons = new Map<string, IncreaseReason | null>();
  for (const { detail } of [...events].reverse()) {
    const items = (detail as { items?: { id: string; increaseReason?: string }[] } | null)?.items ?? [];
    for (const item of items) reasons.set(item.id, isIncreaseReason(item.increaseReason) ? item.increaseReason : null);
  }
  return reasons;
}
export async function getReconciliation(c: InventoryContext, id: string) {
  return stockTransaction(c, c.locationId, async (tx, fresh) => {
    const result = await tx.stockReconciliation.findFirst({ where: { ...scope(fresh), id }, include: { ...details, events: recentEvents } });
    if (!result) throw new InventoryError(404, "Stock check not found.");
    const last = await tx.consumptionObservation.findMany({ where: { ...scope(fresh), productId: { in: result.productIds }, endAt: { lt: result.submittedAt ?? result.createdAt } }, distinct: ["productId"], orderBy: { endAt: "desc" }, select: { productId: true, endAt: true } });
    const waste = await tx.stockMovement.groupBy({ by: ["batchId", "containerId", "fromBucket"], where: { ...scope(fresh), transactionType: { in: ["WASTAGE", "EXPIRY"] }, OR: result.productIds.map(productId => ({ batch: { productId }, occurredAt: { gt: last.find(row => row.productId === productId)?.endAt ?? new Date(0), lte: result.submittedAt ?? new Date() } })) }, _sum: { quantity: true } });
    const containers = await tx.inventoryContainer.findMany({ where: { ...scope(fresh), id: { in: result.items.flatMap(item => item.containerId ? [item.containerId] : []) } }, select: { id: true, storageLocationId: true, serial: true, initialQuantity: true } });
    const reasons = countReasons(result.events);
    const byContainer = new Map(containers.map(container => [container.id, container]));
    // Staff count blind: they never see recorded amounts or waste totals, only which rows are recorded as empty.
    const blind = fresh.access !== "MANAGER";
    return { ...result, items: result.items.map(item => {
      const container = item.containerId ? byContainer.get(item.containerId) : null;
      const recordedWastage = waste.find(row => row.batchId === item.batchId && row.containerId === item.containerId && row.fromBucket === item.bucket)?._sum.quantity?.toFixed() ?? "0";
      return { ...item, expectedQuantity: blind ? null : item.expectedQuantity, recordedEmpty: item.expectedQuantity.isZero(), increaseReason: reasons.get(item.id) ?? null, container: container ? { serial: container.serial, initialQuantity: container.initialQuantity.toFixed() } : null, storageLocationId: item.containerId ? container?.storageLocationId ?? null : item.bucket === "AVAILABLE" ? item.batch.storageLocationId : item.batch.quarantineStorageLocationId, recordedWastage: blind ? null : recordedWastage };
    }) };
  }, "read");
}
export async function createReconciliation(c: InventoryContext, input: CreateInput) {
  return stockTransaction(c, input.expectedLocationId, async (tx, fresh) => {
    const s = scope(fresh), payloadHash = hash(input);
    const previous = await tx.stockReconciliation.findFirst({ where: { ...s, requestKey: input.requestKey } });
    if (previous) {
      if (previous.payloadHash !== payloadHash || previous.createdBy !== fresh.userId) throw new InventoryError(409, "This request key was used for a different stock check.");
      return previous;
    }
    const batches = await loadBatches(tx, fresh, input.productIds);
    if (input.productIds.some(id => !batches.some(b => b.productId === id))) throw new InventoryError(404, "An ingredient has no inventory at this restaurant.");
    // A count starts from recorded stock, which is out of date until the earlier check closes.
    const open = await tx.stockReconciliation.findFirst({ where: { ...s, status: { in: ["DRAFT", "SUBMITTED"] }, productIds: { hasSome: input.productIds } }, select: { status: true, productIds: true } });
    if (open) {
      const name = batches.find(batch => input.productIds.includes(batch.productId) && open.productIds.includes(batch.productId))!.product.name;
      throw new InventoryError(409, open.status === "DRAFT" ? `${name} is already being counted. Finish or cancel that check first.` : `${name} has a count waiting for approval. Approve or cancel it first.`);
    }
    const rows = countRows(batches);
    if (!rows.length || rows.length > 1000) throw new InventoryError(422, "Choose fewer ingredients. Stock checks support 1–1,000 count rows.");
    const result = await tx.stockReconciliation.create({ data: { ...s, requestKey: input.requestKey, payloadHash, productIds: input.productIds, notes: input.notes, createdBy: fresh.userId } });
    await tx.stockReconciliationItem.createMany({ data: rows.map(row => ({ ...s, ...row, reconciliationId: result.id })) });
    await tx.stockReconciliationEvent.create({ data: { ...s, reconciliationId: result.id, requestKey: input.requestKey, payloadHash, revision: 1, action: "CREATE", recordedBy: fresh.userId, detail: { productIds: input.productIds, notes: input.notes } } });
    return result;
  });
}

async function observations(tx: Prisma.TransactionClient, c: InventoryContext, check: { id: string; submittedAt: Date | null; productIds: string[] }, items: { actualQuantity: InstanceType<typeof Decimal> | null; unit: string; batch: { productId: string } }[]) {
  const s = scope(c), endAt = check.submittedAt!;
  for (const productId of check.productIds) {
    const group = items.filter(row => row.batch.productId === productId);
    const units = new Set(group.map(row => row.unit));
    if (units.size !== 1) throw new InventoryError(422, "An ingredient has incompatible stock units; review its catalogue before reconciliation.");
    const unit = group[0].unit as "G" | "ML" | "EACH";
    const closing = group.reduce((sum, row) => sum.plus(row.actualQuantity!), new Decimal(0));
    const opening = await tx.consumptionObservation.findFirst({ where: { ...s, productId, unit }, orderBy: { endAt: "desc" } });
    if (opening && opening.endAt >= endAt) throw new InventoryError(409, "A newer stock check has already been approved for this ingredient. Start a fresh check.");
    const common = { ...s, productId, reconciliationId: check.id, endAt, unit, closingQuantity: closing };
    if (!opening) {
      await tx.consumptionObservation.create({ data: { ...common, startAt: endAt, durationSeconds: 0, dataQuality: "BASELINE", qualityFlags: ["MISSING_OPENING_COUNT"], stockout: closing.eq(0) } });
      continue;
    }
    const movements = await tx.stockMovement.findMany({ where: { ...s, batch: { productId }, occurredAt: { gt: opening.endAt, lte: endAt } }, orderBy: [{ occurredAt: "asc" }, { id: "asc" }] });
    const result = calculateConsumption({ opening: opening.closingQuantity.toFixed(), closing: closing.toFixed(), unit, startAt: opening.endAt, endAt, movements: movements.map(m => ({ ...m, quantity: m.quantity.toFixed() })), timeZone: c.timeZone });
    const lateBeforeOpening = await tx.stockMovement.count({ where: { ...s, batch: { productId }, transactionType: { not: "STOCK_RECONCILIATION" }, occurredAt: { lte: opening.endAt }, recordedAt: { gt: opening.endAt } } });
    if (lateBeforeOpening) { result.qualityFlags.push("LATE_MOVEMENT_BEFORE_OPENING"); result.dataQuality = "NEEDS_REVIEW"; }
    await tx.consumptionObservation.create({ data: { ...common, ...result, startAt: opening.endAt, openingQuantity: opening.closingQuantity, openingReconciliationId: opening.reconciliationId } });
  }
}
export async function changeReconciliation(c: InventoryContext, id: string, input: ReconciliationInput) {
  return stockTransaction(c, input.expectedLocationId, async (tx, fresh) => {
    const s = scope(fresh), payloadHash = hash({ id, ...input });
    const replay = await tx.stockReconciliationEvent.findFirst({ where: { ...s, requestKey: input.requestKey } });
    if (replay) {
      if (replay.payloadHash !== payloadHash || replay.recordedBy !== fresh.userId) throw new InventoryError(409, "This request key was already used for different stock counts.");
      return tx.stockReconciliation.findUniqueOrThrow({ where: { id: replay.reconciliationId } });
    }
    const check = await tx.stockReconciliation.findFirst({ where: { ...s, id }, include: { ...details, events: recentEvents } });
    if (!check) throw new InventoryError(404, "Stock check not found.");
    if (check.revision !== input.expectedRevision) throw new InventoryError(409, "This stock check changed. Reload before saving.");
    if (["APPROVED", "CANCELLED"].includes(check.status)) throw new InventoryError(409, "Closed stock checks cannot be edited. Start a new stock check.");
    if (input.action === "APPROVE" && !fresh.canManage) throw new InventoryError(403, "Only a manager can approve stock checks.");
    if (input.action === "APPROVE" && check.status !== "SUBMITTED") throw new InventoryError(409, "Submit completed counts before approval.");
    if (["SAVE", "SUBMIT"].includes(input.action) && check.status !== "DRAFT") throw new InventoryError(409, "Submitted counts cannot be edited. Cancel and start a new check.");
    if (input.action === "CANCEL" && input.items.length) throw new InventoryError(422, "Cancellation cannot change counts.");
    const now = new Date();
    if (input.action !== "CANCEL") {
      const batches = await loadBatches(tx, fresh, check.productIds);
      const freshRows = countRows(batches);
      const identity = (row: { batchId: string; containerId: string | null; bucket: string }) => `${row.batchId}/${row.containerId ?? "bulk"}/${row.bucket}`;
      if (freshRows.length !== check.items.length || freshRows.some(row => !check.items.some(item => identity(item) === identity(row) && item.stockRevision === row.stockRevision && item.expectedQuantity.eq(row.expectedQuantity)))) throw new InventoryError(409, "Stock changed since this check began. Cancel it and start a fresh check.");
      for (const entry of input.items) {
        const item = check.items.find(row => row.id === entry.id);
        if (!item) throw new InventoryError(422, "A count does not belong to this stock check.");
        const value = entry.actualQuantity === null ? null : stockQuantity(entry.actualQuantity, item.unit);
        // Approval only adds reasons for higher counts; the submitted counts stand.
        if (input.action === "APPROVE") {
          if (!value || !item.actualQuantity || !value.eq(item.actualQuantity)) throw new InventoryError(422, "Approval cannot change counts. Cancel and start a new check to recount.");
          continue;
        }
        const batch = batches.find(row => row.id === item.batchId)!;
        if (item.containerId && value && value.gt(batch.containers.find(row => row.id === item.containerId)!.initialQuantity)) throw new InventoryError(422, "A container count cannot exceed its original capacity.");
        item.actualQuantity = value;
        await tx.stockReconciliationItem.update({ where: { id: item.id }, data: { actualQuantity: value } });
      }
      if (input.action !== "SAVE" && check.items.some(row => row.actualQuantity === null)) throw new InventoryError(422, "Every batch, stock bucket and container needs a physical count, including zero balances.");
      const reasons = countReasons(check.events);
      // A manager approving adds reasons; leaving one out keeps any reason already given.
      for (const entry of input.items) if (input.action !== "APPROVE" || entry.increaseReason) reasons.set(entry.id, entry.increaseReason ?? null);
      // Staff count blind, so a manager explains higher counts when approving instead.
      const explainNow = input.action === "APPROVE" || input.action === "SUBMIT" && fresh.canManage;
      const unexplained = explainNow && check.items.find(row => row.actualQuantity!.gt(row.expectedQuantity) && !reasons.get(row.id));
      if (unexplained) throw new InventoryError(422, input.action === "APPROVE"
        ? `${unexplained.batch.product.name} is counted as more than recorded. Say why it is higher before approving, or cancel the check and recount.`
        : `${unexplained.batch.product.name} is counted as more than recorded. Check the amount, or say why it is higher. Register deliveries in Add stock.`);
      if (input.action === "APPROVE") {
        for (const item of check.items) {
          const batch = batches.find(row => row.id === item.batchId)!;
          const delta = item.actualQuantity!.minus(item.expectedQuantity);
          if (delta.eq(0)) continue;
          const before = batchBalance(batch), enters = delta.gt(0), why = enters && reasons.get(item.id);
          await setCountBalance(tx, batch, item.containerId, item.bucket as "AVAILABLE" | "QUARANTINED", item.actualQuantity!, "STOCK_RECONCILIATION", now);
          await tx.stockMovement.create({ data: { ...s, batchId: batch.id, containerId: item.containerId, unit: item.unit, transactionType: "STOCK_RECONCILIATION", quantity: delta.abs(), fromBucket: enters ? "EXTERNAL" : item.bucket, toBucket: enters ? item.bucket : "DISCARDED", previousStockQuantity: before, updatedStockQuantity: before.plus(delta), occurredAt: check.submittedAt!, recordedBy: fresh.userId, referenceId: check.id, requestKey: `check:${check.id}:${item.id}`, payloadHash, reason: `Approved physical stock correction. ${why ? `${increaseReasons[why]}. ` : ""}${check.notes}` } });
        }
        await observations(tx, fresh, check, check.items);
      }
    }
    const result = await tx.stockReconciliation.update({ where: { id }, data: { notes: input.action === "APPROVE" ? check.notes : input.notes, revision: { increment: 1 }, ...(input.action === "SUBMIT" ? { status: "SUBMITTED", submittedBy: fresh.userId, submittedAt: now } : input.action === "APPROVE" ? { status: "APPROVED", approvedBy: fresh.userId, approvedAt: now } : input.action === "CANCEL" ? { status: "CANCELLED" } : {}) } });
    await tx.stockReconciliationEvent.create({ data: { ...s, reconciliationId: id, requestKey: input.requestKey, payloadHash, revision: result.revision, action: input.action, recordedBy: fresh.userId, detail: JSON.parse(JSON.stringify({ items: input.items, notes: input.notes })) as Prisma.InputJsonObject } });
    return result;
  });
}
