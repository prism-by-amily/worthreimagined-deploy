import "server-only";
import { Prisma, type ProductAllergenCheck } from "@/generated/prisma/client";
import type { InventoryContext } from "@/lib/inventory/context";
import { InventoryError } from "@/lib/inventory/errors";
import { allergenLabel, allergenStatus, type BatchAllergens } from "./allergens";

type Tx = Prisma.TransactionClient;
type Scope = { organisationId: string; restaurantLocationId: string };
export type AllergenCheck = Pick<ProductAllergenCheck, "id" | "status" | "detailsRevision" | "contains" | "mayContain" | "details" | "evidence">;

/**
 * For any query over `inventory_batches b`: `ac` is the product's current check
 * and `bc` the latest match recorded for the batch. A batch's allergens are
 * known only when `allergensConfirmed` is true, and are then the ones on check
 * `bc.check_id`, which may be an earlier recipe's.
 */
export const allergenJoins = Prisma.sql`
  LEFT JOIN LATERAL (
    SELECT c.status, c.details_revision FROM product_allergen_checks c
    WHERE c.product_id = b.product_id AND c.organisation_id = b.organisation_id ORDER BY c.revision DESC LIMIT 1
  ) ac ON true
  LEFT JOIN LATERAL (
    SELECT m.check_id, m.details_revision FROM batch_allergen_checks m
    WHERE m.batch_id = b.id AND m.organisation_id = b.organisation_id AND m.restaurant_location_id = b.restaurant_location_id ORDER BY m.id DESC LIMIT 1
  ) bc ON true`;
export const allergensConfirmed = Prisma.sql`COALESCE(ac.status = 'VERIFIED' AND bc.check_id IS NOT NULL AND bc.details_revision = ac.details_revision, false)`;

/** The current check of each product, in one read. */
export async function currentChecks(tx: Tx, organisationId: string, productIds: string[]): Promise<Map<string, AllergenCheck>> {
  if (!productIds.length) return new Map();
  const rows = await tx.productAllergenCheck.findMany({
    where: { organisationId, productId: { in: [...new Set(productIds)] } }, distinct: ["productId"], orderBy: [{ productId: "asc" }, { revision: "desc" }],
    select: { productId: true, id: true, status: true, detailsRevision: true, contains: true, mayContain: true, details: true, evidence: true },
  });
  return new Map(rows.map((row) => [row.productId, row]));
}

/** What is known about each batch's allergens. Batches outside the scope are left out. */
export async function batchAllergens(tx: Tx, scope: Scope, batchIds: string[]): Promise<Map<string, BatchAllergens>> {
  if (!batchIds.length) return new Map();
  const batches = await tx.inventoryBatch.findMany({
    where: { ...scope, id: { in: batchIds } },
    select: { id: true, productId: true, allergenChecks: { orderBy: { id: "desc" }, take: 1, select: { checkId: true, detailsRevision: true, check: { select: { contains: true, mayContain: true, details: true } } } } },
  });
  const checks = await currentChecks(tx, scope.organisationId, batches.map((batch) => batch.productId));
  return new Map(batches.map((batch) => {
    const current = checks.get(batch.productId) ?? null, match = batch.allergenChecks[0] ?? null, status = allergenStatus(current, match);
    return [batch.id, { status, label: status === "CONFIRMED" && match?.check ? allergenLabel(match.check) : null, holdReason: status === "ON_HOLD" ? current!.evidence : null }];
  }));
}
export const unknownAllergens: BatchAllergens = { status: "UNCHECKED", label: null, holdReason: null };

/** Someone receiving stock read this batch's label and it says what the current check says. */
export async function confirmDelivery(tx: Tx, context: InventoryContext, batch: { id: string; productId: string; name: string }, checkId: string) {
  const current = (await currentChecks(tx, context.organisationId, [batch.productId])).get(batch.productId);
  if (current?.id !== checkId || current.status !== "VERIFIED") throw new InventoryError(409, `The allergens recorded for ${batch.name} changed. Search for the product again and compare the label before saving.`);
  await tx.batchAllergenCheck.create({ data: { organisationId: context.organisationId, restaurantLocationId: context.locationId, batchId: batch.id, productId: batch.productId, checkId, detailsRevision: current.detailsRevision, recordedBy: context.userId } });
}
