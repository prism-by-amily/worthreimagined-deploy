import type { Product } from "@/generated/prisma/client";
import type { InventoryContext } from "./context";
import type { BatchInput } from "./types";
import { InventoryError } from "./errors";
import { openingRuleComplete } from "./opening-rules";
import { batchQuantities, Decimal } from "./quantities";

export type StockSafetyProduct = Pick<Product, "openingLifeHours" | "manufacturerOpeningInstructions" | "afterOpeningStorageType" | "openingRuleEvidence" | "openingRuleVerification" | "storageType" | "temperatureCheckRequired" | "safetyVerifiedAt" | "safetyEvidence" | "minimumDeliveryTemperature" | "maximumDeliveryTemperature">;

export function stockVerification(product: StockSafetyProduct, input: BatchInput, deadline: Date | null, context: InventoryContext, now: Date) {
  const flags: string[] = [];
  if (!input.manufacturerBatchNumber) flags.push("MANUFACTURER_BATCH_UNAVAILABLE");
  if (!openingRuleComplete({ ...product, openingLifeHours: product.openingLifeHours?.toFixed() ?? null })) flags.push("OPENING_RULE_UNVERIFIED");
  // The product may be checked while this delivery's own label is not.
  if (!input.allergenCheckId) flags.push("ALLERGENS_UNVERIFIED");
  if (!input.printedExpiryDate && input.dateType !== "NOT_APPLICABLE") flags.push("PRINTED_DATE_UNVERIFIED");
  const q = batchQuantities(input);
  if (input.packagingCondition !== "INTACT") flags.push("PACKAGING_REQUIRES_REVIEW");
  const requiresTemperature = product.storageType !== "AMBIENT" || product.temperatureCheckRequired;
  const temperatureVerified = product.safetyVerifiedAt && product.safetyEvidence && product.minimumDeliveryTemperature !== null && product.maximumDeliveryTemperature !== null;
  const temperatureInRange = input.deliveryTemperature !== null && temperatureVerified && new Decimal(input.deliveryTemperature).gte(product.minimumDeliveryTemperature!) && new Decimal(input.deliveryTemperature).lte(product.maximumDeliveryTemperature!);
  if (requiresTemperature && !temperatureInRange) flags.push("DELIVERY_TEMPERATURE_REQUIRES_REVIEW");

  if (q.accepted.gt(0)) {
    if (input.dateType === "UNKNOWN" || ((input.dateType === "USE_BY" || input.dateType === "BEST_BEFORE") && !deadline)) throw new InventoryError(422, "Missing or unknown printed dates require rejection or quarantine.");
    if (input.dateType === "USE_BY" && deadline && deadline <= now) throw new InventoryError(422, "Expired use-by stock cannot enter usable inventory.");
    if (input.dateType === "NOT_APPLICABLE" && !context.canManage) throw new InventoryError(403, "A manager must confirm that printed dates do not apply.");
    if (input.dateType === "BEST_BEFORE" && deadline && deadline <= now && (!input.qualityReviewNote || !context.canManage)) throw new InventoryError(422, "A manager must record a quality review before accepting stock past its best-before date.");
    if (input.packagingCondition !== "INTACT") throw new InventoryError(422, "Damaged, opened or unchecked packaging must be rejected or quarantined.");
    if (requiresTemperature && !temperatureInRange) throw new InventoryError(422, "Accepted stock requires a delivery temperature within verified product limits. Otherwise reject or quarantine it.");
  }
  return flags;
}
