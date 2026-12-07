import "server-only";
import { getDb } from "@/lib/db";
import { locationContext, type InventoryContext } from "./context";
import { InventoryError } from "./errors";
import type { OpeningRuleInput } from "./types";

const select = {
  id: true, name: true, manufacturerOpeningInstructions: true, openingLifeHours: true,
  openingRuleVerification: true, afterOpeningStorageType: true, afterOpeningStorageInstructions: true,
  openingRuleEvidence: true, openingRuleVerifiedAt: true,
} as const;

type RuleProduct = { id: string; name: string; manufacturerOpeningInstructions: string | null; openingLifeHours: { toFixed(): string } | null; openingRuleVerification: OpeningRuleInput["openingRuleVerification"]; afterOpeningStorageType: OpeningRuleInput["afterOpeningStorageType"]; afterOpeningStorageInstructions: string | null; openingRuleEvidence: string | null; openingRuleVerifiedAt: Date | null };
function view(product: RuleProduct) {
  const { id, name, openingRuleVerifiedAt, ...fields } = product;
  return { id, name, verifiedAt: openingRuleVerifiedAt?.toISOString() ?? null, rule: { ...fields, openingLifeHours: product.openingLifeHours?.toFixed() ?? null } };
}

export async function getProductOpeningRule(context: InventoryContext, id: string) {
  const product = await getDb().product.findFirst({ where: { id, organisationId: context.organisationId, archivedAt: null }, select });
  if (!product) throw new InventoryError(404, "Product not found.");
  return view(product);
}

export async function saveProductOpeningRule(context: InventoryContext, id: string, rule: OpeningRuleInput) {
  return getDb().$transaction(async (tx) => {
    const fresh = await locationContext(context.userId, context.locationId, tx);
    if (fresh.organisationId !== context.organisationId) throw new InventoryError(409, "The restaurant context changed. Reload and try again.");
    if (!fresh.canManage) throw new InventoryError(403, "Only an owner or admin can change product opening rules.");
    const product = await tx.product.findFirst({ where: { id, organisationId: fresh.organisationId, archivedAt: null }, select: { id: true } });
    if (!product) throw new InventoryError(404, "Product not found.");
    const verified = rule.openingRuleVerification === "VERIFIED";
    const updated = await tx.product.update({ where: { id: product.id }, data: {
      ...rule, openingRuleVerifiedAt: verified ? new Date() : null, openingRuleVerifiedBy: verified ? fresh.userId : null,
    }, select });
    // Update only the current catalogue rule. Delivery snapshots remain immutable.
    return view(updated);
  }, { isolationLevel: "Serializable" });
}
