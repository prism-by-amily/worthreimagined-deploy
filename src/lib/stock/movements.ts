import "server-only";
import { canonical, unitInfo } from "@/lib/inventory/quantities";
import { InventoryError } from "@/lib/inventory/errors";
import type { InventoryContext } from "@/lib/inventory/context";
import { batchBalance, loadBatches, setCountBalance } from "./balances";
import { hash, scope, stockTransaction } from "./transaction";
import { incomingTypes, type MovementInput } from "./domain";

export async function recordMovement(c: InventoryContext, input: MovementInput) {
  return stockTransaction(c, input.expectedLocationId, async (tx, fresh) => {
    const s = scope(fresh), payloadHash = hash(input);
    // Staff never see running balances, so counts stay blind.
    const shown = <T extends object>(movement: T) => fresh.access === "MANAGER" ? movement : { ...movement, previousStockQuantity: null, updatedStockQuantity: null };
    const previous = await tx.stockMovement.findFirst({ where: { ...s, requestKey: input.requestKey } });
    if (previous) {
      if (previous.payloadHash !== payloadHash || previous.recordedBy !== fresh.userId) throw new InventoryError(409, "This request key was used for different movement input.");
      return shown(previous);
    }
    if (!["CONSUMPTION", "WASTAGE", "EXPIRY"].includes(input.type) && !fresh.canManage) throw new InventoryError(403, "Only a manager can record transfers, redistribution or stock corrections.");
    const info = await tx.inventoryBatch.findFirst({ where: { ...s, id: input.batchId }, select: { productId: true } });
    if (!info) throw new InventoryError(404, "Stock batch not found.");
    const batch = (await loadBatches(tx, fresh, [info.productId], input.batchId)).find(b => b.id === input.batchId)!;
    if (batch.stockRevision !== input.expectedRevision) throw new InventoryError(409, "Stock changed. Reload the balance before recording this movement.");
    if (unitInfo(input.unit).base !== batch.unit) throw new InventoryError(422, "Measurement unit must match the batch dimension.");
    const q = canonical(input.quantity, input.unit);
    if (q.decimalPlaces() > 6 || q.gte("100000000000000")) throw new InventoryError(422, "Converted quantity exceeds the supported precision or range.");
    const now = new Date(), occurredAt = new Date(input.occurredAt);
    if (occurredAt > now || occurredAt < (await tx.stockReceipt.findUniqueOrThrow({ where: { id: batch.receiptId } })).receivedAt) throw new InventoryError(422, "Movement time must be after receipt and no later than now.");
    if (input.bucket === "QUARANTINED" && ["CONSUMPTION", "DONATION", "SALE", "TRANSFER_OUT"].includes(input.type)) throw new InventoryError(422, "Quarantined stock cannot be consumed or redistributed.");
    if (["ADJUSTMENT_IN", "ADJUSTMENT_OUT"].includes(input.type) && input.notes.length < 3) throw new InventoryError(422, "Stock corrections require an explanatory note.");
    const enters = incomingTypes.includes(input.type);
    const lastPhysicalCount = await tx.consumptionObservation.findFirst({ where: { ...s, productId: batch.productId, reconciliation: { items: { some: { batchId: batch.id } } } }, orderBy: { endAt: "desc" }, select: { endAt: true } });
    let affectsStock = !lastPhysicalCount || occurredAt > lastPhysicalCount.endAt;
    if (input.compensatesMovementId) {
      if (!fresh.canManage) throw new InventoryError(403, "Only a manager can compensate a movement.");
      const original = await tx.stockMovement.findFirst({ where: { ...s, id: input.compensatesMovementId, batchId: batch.id } });
      if (!original || !original.quantity.eq(q) || original.containerId !== input.containerId || (original.toBucket === input.bucket) === enters || original.transactionType === "STOCK_RECONCILIATION") throw new InventoryError(422, "A compensation must reverse the same stock, container and quantity. Use a new stock check to correct reconciliation.");
      if (occurredAt.getTime() !== original.occurredAt.getTime()) throw new InventoryError(422, "A compensating entry must use the original movement timestamp so it corrects the same observation period.");
      affectsStock = affectsStock && original.affectsStock;
      if (await tx.stockMovement.findFirst({ where: { compensatesMovementId: original.id } })) throw new InventoryError(409, "This movement already has a compensating transaction.");
    }
    const retained = batchBalance(batch);
    const container = input.containerId ? batch.containers.find(row => row.id === input.containerId) : null;
    const current = batch.trackingMode === "PACKAGED" ? container?.remainingQuantity : input.bucket === "AVAILABLE" ? batch.bulkAvailableQuantity : batch.bulkQuarantinedQuantity;
    if (!current) throw new InventoryError(422, "Select the individual container to change packaged stock.");
    const next = enters ? current.plus(q) : current.minus(q);
    if (batch.trackingMode === "PACKAGED" && (!container || (container.disposition === "ACCEPTED" ? "AVAILABLE" : "QUARANTINED") !== input.bucket)) throw new InventoryError(422, "Choose a container in the selected stock bucket.");
    if (batch.trackingMode === "BULK" && input.containerId) throw new InventoryError(422, "Bulk stock has no container identity.");
    // A verified physical closing count already contains these historical
    // movements. Record their classification without depleting current stock twice.
    if (affectsStock) await setCountBalance(tx, batch, input.containerId, input.bucket, next, input.type, now);
    return shown(await tx.stockMovement.create({ data: { ...s, batchId: batch.id, containerId: input.containerId, unit: batch.unit, transactionType: input.type, affectsStock, quantity: q, fromBucket: enters ? "EXTERNAL" : input.bucket, toBucket: enters ? input.bucket : input.type === "CONSUMPTION" ? "CONSUMED" : "DISCARDED", previousStockQuantity: retained, updatedStockQuantity: !affectsStock ? retained : enters ? retained.plus(q) : retained.minus(q), referenceId: input.referenceId, requestKey: input.requestKey, payloadHash, compensatesMovementId: input.compensatesMovementId, occurredAt, recordedBy: fresh.userId, reason: input.notes } }));
  });
}
