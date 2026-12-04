import { Prisma } from "@/generated/prisma/browser";
import type { BatchInput, Unit } from "./types";
import { InventoryError } from "./errors";

export const Decimal = Prisma.Decimal;
export const normaliseName = (name: string) => name.trim().toLocaleLowerCase("en-GB");
const units = { G: { base: "G", factor: "1" }, KG: { base: "G", factor: "1000" }, ML: { base: "ML", factor: "1" }, L: { base: "ML", factor: "1000" }, EACH: { base: "EACH", factor: "1" } } as const;
export function unitInfo(unit: Unit) { return units[unit]; }
export function quantity(value: string) { return new Decimal(value); }
export function canonical(value: string, unit: Unit) { return quantity(value).mul(units[unit].factor); }

export function batchQuantities(batch: BatchInput) {
  const packaged = batch.trackingMode === "PACKAGED";
  const capacity = packaged ? canonical(batch.quantityPerContainer!, batch.unit) : null;
  const received = packaged ? capacity!.mul(batch.receivedContainerCount!) : canonical(batch.receivedQuantity!, batch.unit);
  const accepted = packaged ? capacity!.mul(batch.acceptedContainerCount!) : canonical(batch.acceptedQuantity!, batch.unit);
  const rejected = packaged ? capacity!.mul(batch.rejectedContainerCount!) : canonical(batch.rejectedQuantity!, batch.unit);
  const quarantined = packaged ? capacity!.mul(batch.quarantinedContainerCount!) : canonical(batch.quarantinedQuantity!, batch.unit);
  if (!received.gt(0) || !accepted.plus(rejected).plus(quarantined).eq(received)) throw new InventoryError(422, "Accepted, rejected and quarantined quantities must equal the received quantity.");
  for (const value of [received, accepted, rejected, quarantined, ...(capacity ? [capacity] : [])]) {
    if (!value.isFinite() || value.lt(0) || value.decimalPlaces() > 6 || value.gte("100000000000000")) throw new InventoryError(422, "Quantity exceeds the supported precision or range.");
    if (batch.unit === "EACH" && !value.isInteger()) throw new InventoryError(422,"Individual pieces must use whole quantities.");
  }
  return { received, accepted, rejected, quarantined, capacity, unit: units[batch.unit].base };
}
