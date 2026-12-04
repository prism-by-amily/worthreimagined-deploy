import type { BatchInput } from "./types";
import { Decimal, batchQuantities, unitInfo } from "./quantities";
import { InventoryError } from "./errors";

export function batchCosts(batch: BatchInput) {
  if (!batch.cost) return { total: null, unitCost: null };
  const q = batchQuantities(batch);
  const price = new Decimal(batch.cost.amount);
  if (batch.cost.basis === "PER_CONTAINER" && batch.trackingMode !== "PACKAGED") throw new InventoryError(422, "Per-container pricing requires packaged stock.");
  const total = batch.cost.basis === "TOTAL_BATCH" ? price : batch.cost.basis === "PER_CONTAINER" ? price.mul(batch.receivedContainerCount!) : price.mul(q.received.div(unitInfo(batch.unit).factor));
  if (!total.isFinite() || total.gte("100000000000000")) throw new InventoryError(422, "Purchase value exceeds the supported range.");
  return { total: total.toDecimalPlaces(6, Decimal.ROUND_HALF_UP), unitCost: total.div(q.received).toDecimalPlaces(6, Decimal.ROUND_HALF_UP) };
}
