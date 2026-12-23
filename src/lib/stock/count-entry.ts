import { Decimal } from "@/lib/inventory/quantities";
import type { CountItem } from "./views";

type CountReference = Pick<CountItem, "expectedQuantity" | "unit" | "container">;

/**
 * Stock only goes up when something arrives, and deliveries are recorded separately with
 * their own use-by date. A higher count is therefore a correction, and must say why.
 */
export const increaseReasons = { RECORD_WRONG: "The recorded amount was wrong", FOUND: "Found more of this batch" } as const;
export type IncreaseReason = keyof typeof increaseReasons;
export const isIncreaseReason = (value: unknown): value is IncreaseReason => typeof value === "string" && Object.hasOwn(increaseReasons, value);

export function validPhysicalCount(value: string | undefined, item: CountReference) {
  if (!value || !/^\d{1,14}(?:\.\d{1,6})?$/.test(value)) return false;
  const quantity = new Decimal(value);
  return (item.unit !== "EACH" || quantity.isInteger()) &&
    (!item.container || quantity.lte(item.container.initialQuantity));
}

/** Never true in a blind count: without the recorded amount there is nothing to compare. */
export function isIncrease(value: string | undefined, item: CountReference) {
  return item.expectedQuantity !== null && validPhysicalCount(value, item) && new Decimal(value!).gt(item.expectedQuantity);
}

/** A container's full size, else the recorded amount; null for loose stock in a blind count. */
export function countReference(item: CountReference) {
  return item.container?.initialQuantity ?? item.expectedQuantity;
}

export function countFractions(item: CountReference) {
  const known = countReference(item);
  if (known === null || item.unit === "EACH") return [];
  const reference = new Decimal(known);
  if (reference.lte(0)) return [];
  return [{ label: "¼", fraction: "0.25" }, { label: "½", fraction: "0.5" }, { label: "¾", fraction: "0.75" },
    ...(item.container ? [{ label: "Full", fraction: "1" }] : [])]
    .map(choice => ({ ...choice, quantity: reference.mul(choice.fraction).toDecimalPlaces(6, Decimal.ROUND_DOWN).toFixed() }))
    // An opened container cannot refill, so never offer more than it is recorded to hold.
    // Blind counts offer every fraction, so the choices don't hint at the recorded amount.
    .filter(choice => new Decimal(choice.quantity).gt(0) && (item.expectedQuantity === null || new Decimal(choice.quantity).lte(item.expectedQuantity)));
}

export function countUnits(unit: string) {
  return unit === "G" ? ["G", "KG"] : unit === "ML" ? ["ML", "L"] : [unit];
}

export function defaultCountUnit(item: CountReference) {
  const reference = countReference(item);
  // Without a reference (loose stock, counted blind) start in kilograms or litres, as kitchen scales and jugs read.
  return reference === null || new Decimal(reference).gte(1000) ? item.unit === "G" ? "KG" : item.unit === "ML" ? "L" : item.unit : item.unit;
}

// Keep incomplete input intact while typing. Validation happens in base units,
// including six-place precision and whole-piece/container-capacity checks.
export function convertCount(value: string, baseUnit: string, displayUnit: string, toBase: boolean) {
  if (!/^\d+(?:\.\d*)?$/.test(value)) return value;
  const factor = baseUnit === "G" && displayUnit === "KG" || baseUnit === "ML" && displayUnit === "L" ? 1000 : 1;
  return (toBase ? new Decimal(value).mul(factor) : new Decimal(value).div(factor)).toFixed();
}

// Empty rows still need an explicit physical confirmation. Never overwrite an
// entered count or treat an unseen/nonzero row as empty.
export function confirmEmptyCounts(items: CountItem[], counts: Record<string, string>) {
  const next = { ...counts };
  for (const item of items) {
    if (item.recordedEmpty && !(counts[item.id] ?? "").trim()) next[item.id] = "0";
  }
  return next;
}
