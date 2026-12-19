import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { InventoryContext } from "@/lib/inventory/context";
import { Decimal } from "@/lib/inventory/quantities";
import { InventoryError } from "@/lib/inventory/errors";
import { scope } from "./transaction";

export async function loadBatches(tx: Prisma.TransactionClient, c: InventoryContext, productIds: string[], batchId?: string) {
  const batches = await tx.inventoryBatch.findMany({ where: { ...scope(c), productId: { in: productIds }, ...(batchId ? { id: batchId } : {}) }, include: { product: { select: { name: true, categoryId: true } }, storage: { select: { id: true, name: true } }, quarantineStorage: { select: { id: true, name: true } }, containers: { orderBy: { id: "asc" } } }, orderBy: { id: "asc" }, take: 501 });
  if (batches.length > 500) throw new InventoryError(422, "Choose fewer ingredients; a stock check supports 500 batches.");
  return batches;
}
export type LoadedBatch = Awaited<ReturnType<typeof loadBatches>>[number];
export function batchBalance(batch: LoadedBatch) {
  return batch.trackingMode === "BULK" ? batch.bulkAvailableQuantity.plus(batch.bulkQuarantinedQuantity) : batch.containers.reduce((sum, c) => sum.plus(c.remainingQuantity), new Decimal(0));
}
export function countRows(batches: LoadedBatch[]) {
  return batches.flatMap<{ batchId: string; unit: LoadedBatch["unit"]; stockRevision: number; containerId: string | null; bucket: "AVAILABLE" | "QUARANTINED"; expectedQuantity: InstanceType<typeof Decimal>; effectiveDeadlineAt: Date | null }>(batch => {
    const base = { batchId: batch.id, unit: batch.unit, stockRevision: batch.stockRevision };
    if (batch.trackingMode === "BULK") return [
      { ...base, containerId: null, bucket: "AVAILABLE" as const, expectedQuantity: batch.bulkAvailableQuantity, effectiveDeadlineAt: batch.printedDeadlineAt },
      { ...base, containerId: null, bucket: "QUARANTINED" as const, expectedQuantity: batch.bulkQuarantinedQuantity, effectiveDeadlineAt: batch.printedDeadlineAt },
    ];
    return batch.containers.map(c => ({ ...base, containerId: c.id, bucket: c.disposition === "ACCEPTED" ? "AVAILABLE" as const : "QUARANTINED" as const, expectedQuantity: c.remainingQuantity, effectiveDeadlineAt: c.effectiveDeadlineAt }));
  });
}
export async function setCountBalance(tx: Prisma.TransactionClient, batch: LoadedBatch, containerId: string | null, bucket: "AVAILABLE" | "QUARANTINED", next: InstanceType<typeof Decimal>, type: string, now: Date) {
  if (next.lt(0) || next.gte("100000000000000")) throw new InventoryError(422, "Stock balance is outside its supported range.");
  if (batch.trackingMode === "BULK") {
    if (containerId) throw new InventoryError(422, "Bulk stock has no container identity.");
    await tx.inventoryBatch.update({ where: { id: batch.id }, data: bucket === "AVAILABLE" ? { bulkAvailableQuantity: next } : { bulkQuarantinedQuantity: next } });
    if (bucket === "AVAILABLE") batch.bulkAvailableQuantity = next; else batch.bulkQuarantinedQuantity = next;
    return;
  }
  const container = batch.containers.find(c => c.id === containerId);
  if (!container || (container.disposition === "ACCEPTED" ? "AVAILABLE" : "QUARANTINED") !== bucket) throw new InventoryError(422, "Choose a container in the selected stock bucket.");
  if (next.gt(container.initialQuantity)) throw new InventoryError(422, "A container cannot exceed its original capacity. Register recovered containers through Add stock.");
  // Restored depleted containers return to OPENED; never recreate sealed food or
  // extend an existing effective expiry date through a stock correction.
  const state = next.eq(0) ? type === "CONSUMPTION" ? "CONSUMED" as const : "DISCARDED" as const : ["CONSUMED", "DISCARDED"].includes(container.state) ? "OPENED" as const : container.state;
  await tx.inventoryContainer.update({ where: { id: container.id }, data: { remainingQuantity: next, state, ...(next.eq(0) ? type === "CONSUMPTION" ? { consumedAt: now } : { discardedAt: now } : {}) } });
  container.remainingQuantity = next; container.state = state;
}
