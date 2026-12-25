import "server-only";
import { createHash } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { locationContext, type InventoryContext } from "@/lib/inventory/context";
import { InventoryError } from "@/lib/inventory/errors";
import { recordedProduct } from "@/lib/inventory/listing";
import { Decimal } from "@/lib/inventory/quantities";
import { actionView, planSelect } from "@/lib/expiry/action-plans";
import type { BatchAllergens } from "@/lib/allergens/allergens";
import { allergenJoins, allergensConfirmed, batchAllergens, unknownAllergens } from "@/lib/allergens/batches";
import { liveTotal, OFFER_PAGE_SIZE as PAGE_SIZE, offerBlock, offerGroups, validateOffer, type OfferCounts, type OfferInput, type OfferListing, type OfferSearch, type OfferStatus, type PlannedStock } from "./offers";

const stockSelect = { ...planSelect, batchId: true, unit: true, batch: { select: {
  productId: true,
  internalCode: true, manufacturerBatchNumber: true, dateType: true, printedExpiryDate: true, printedDeadlineAt: true, quantityPerContainer: true, productSnapshot: true,
  product: { select: { name: true, brand: true } }, storage: { select: { name: true } },
} } } as const;
type PlanRecord = Prisma.ExpiryActionPlanGetPayload<{ select: typeof stockSelect }>;
type Fact = { planId: string; eligible: string; allocated: string; available: string };
type RowKey = Fact & { id: string; source: "plan" | "offer"; status: OfferStatus };

/** One restaurant's plans and offers, or every restaurant's live offers open to these audiences. */
export type FactScope = Pick<InventoryContext, "organisationId" | "locationId"> | { audiences: readonly string[] };

// The same database facts drive the table, dropdown, transactional save and the
// recipients' list, so an offer is live in exactly one sense everywhere.
// Offer allocations never change physical inventory. Expired/cancelled/deleted offers release them.
export function facts(scope: FactScope, at: Date) {
  const open = "audiences" in scope;
  const plans = open
    ? Prisma.sql`p.id IN (SELECT live.plan_id FROM redistribution_offers live WHERE live.status = 'AVAILABLE' AND live.deleted_at IS NULL AND live.collection_end > ${at} AND live.audience::text = ANY(${[...scope.audiences]}::text[]))`
    : Prisma.sql`p.organisation_id = ${scope.organisationId}::uuid AND p.restaurant_location_id = ${scope.locationId}::uuid`;
  const offers = open
    ? Prisma.sql`o.audience::text = ANY(${[...scope.audiences]}::text[])`
    : Prisma.sql`o.organisation_id = ${scope.organisationId}::uuid AND o.restaurant_location_id = ${scope.locationId}::uuid`;
  return Prisma.sql`WITH facts AS (
    SELECT p.id AS "planId", p.batch_id, p.kind, p.status AS plan_status, p.due_at,
      p.quantity AS planned_quantity, p.updated_at,
      b.date_type, b.printed_expiry_date, b.printed_deadline_at,
      concat_ws(' ', pr.name, pr.brand, b.internal_code, b.manufacturer_batch_number) AS search_text,
      b.product_id, pr.name AS product_name, bc.check_id AS allergen_check_id, ${allergensConfirmed} AS allergens_confirmed,
      h.eligible::text AS eligible, a.allocated::text AS allocated,
      GREATEST(0, LEAST(p.quantity, h.eligible) - a.allocated)::text AS available
    FROM expiry_action_plans p
    JOIN inventory_batches b ON b.id = p.batch_id AND b.organisation_id = p.organisation_id AND b.restaurant_location_id = p.restaurant_location_id
    JOIN products pr ON pr.id = b.product_id AND pr.organisation_id = b.organisation_id
    ${allergenJoins}
    CROSS JOIN LATERAL (
      SELECT CASE WHEN b.tracking_mode = 'BULK' THEN b.bulk_available_quantity ELSE COALESCE((
        SELECT SUM(c.remaining_quantity) FROM inventory_containers c
        WHERE c.batch_id = b.id AND c.organisation_id = b.organisation_id AND c.restaurant_location_id = b.restaurant_location_id
          AND c.disposition = 'ACCEPTED' AND c.state = 'SEALED' AND c.remaining_quantity > 0
      ), 0) END AS eligible
    ) h
    CROSS JOIN LATERAL (
      SELECT COALESCE(SUM(o.quantity), 0) AS allocated FROM redistribution_offers o
      WHERE o.batch_id = b.id AND o.organisation_id = b.organisation_id AND o.restaurant_location_id = b.restaurant_location_id
        AND o.status = 'AVAILABLE' AND o.deleted_at IS NULL AND o.collection_end > ${at}
    ) a
    WHERE ${plans}
  ), rows AS (
    SELECT f."planId" AS id, 'plan' AS source, 'PLANNED' AS status, NULL::text AS mode, f.search_text, f.updated_at AS sort_at,
      f."planId", f.eligible, f.allocated, f.available
    FROM facts f WHERE f.kind = 'REDISTRIBUTE' AND f.plan_status IN ('PLANNED', 'IN_PROGRESS')
      AND (f.available::numeric > 0 OR f.allocated::numeric = 0)
    UNION ALL
    SELECT o.id, 'offer', CASE
      WHEN o.deleted_at IS NOT NULL THEN 'DELETED'
      WHEN o.status = 'CANCELLED' THEN 'CANCELLED'
      WHEN o.collection_end <= ${at} THEN 'EXPIRED'
      WHEN f.kind <> 'REDISTRIBUTE' OR f.plan_status NOT IN ('PLANNED', 'IN_PROGRESS')
        OR f.planned_quantity < f.allocated::numeric OR f.eligible::numeric < f.allocated::numeric
        OR o.collection_end > f.due_at OR f.date_type = 'UNKNOWN'
        OR (f.date_type IN ('USE_BY', 'BEST_BEFORE') AND (f.printed_expiry_date IS NULL OR f.printed_deadline_at IS NULL OR f.printed_deadline_at <= ${at}))
        OR NOT f.allergens_confirmed
      THEN 'NEEDS_REVIEW' ELSE 'AVAILABLE' END,
      o.mode::text, f.search_text, o.created_at, f."planId", f.eligible, f.allocated, f.available
    FROM redistribution_offers o JOIN facts f ON f."planId" = o.plan_id
    WHERE ${offers}
  )`;
}
function stockView(plan: PlanRecord, fact: Fact, allergens: BatchAllergens | undefined, at: string, timeZone: string): PlannedStock {
  const snapshot = recordedProduct(plan.batch.productSnapshot);
  const stock: PlannedStock = {
    plan: actionView(plan), batchId: plan.batchId, productId: plan.batch.productId, batchCode: plan.batch.internalCode, batchLabel: plan.batch.manufacturerBatchNumber ?? plan.batch.internalCode,
    name: plan.batch.product.name, brand: plan.batch.product.brand, unit: plan.unit, quantityPerContainer: plan.batch.quantityPerContainer?.toFixed() ?? null,
    available: new Decimal(fact.available).toFixed(), eligible: new Decimal(fact.eligible).toFixed(), allocated: new Decimal(fact.allocated).toFixed(), dateType: plan.batch.dateType,
    printedDate: plan.batch.printedExpiryDate?.toISOString() ?? null, printedDeadlineAt: plan.batch.printedDeadlineAt?.toISOString() ?? null,
    allergens: allergens ?? unknownAllergens,
    storage: snapshot.storageInstructions ?? plan.batch.storage?.name ?? "Storage instructions not recorded", blocked: null,
  };
  stock.blocked = offerBlock(stock, at, timeZone);
  if (!stock.blocked && stock.quantityPerContainer && new Decimal(stock.available).lt(stock.quantityPerContainer)) stock.blocked = "Less than one whole unopened container remains in this plan.";
  return stock;
}
async function freshContext(context: InventoryContext, tx: Prisma.TransactionClient, write = false) {
  const fresh = await locationContext(context.userId, context.locationId, tx);
  if (fresh.organisationId !== context.organisationId) throw new InventoryError(409, "The restaurant changed. Reload this page.");
  if (write && !fresh.canManage) throw new InventoryError(403, "Only a manager can manage redistribution offers.");
  return fresh;
}

export async function listOffers(context: InventoryContext, search: OfferSearch): Promise<OfferListing> {
  return getDb().$transaction(async (tx) => {
    const fresh = await freshContext(context, tx);
    const at = new Date(); const base = facts(fresh, at);
    const matches = Prisma.sql`((${search.mode} = 'all' OR mode = ${search.mode}) AND strpos(lower(search_text), lower(${search.q})) > 0)`;
    const where = Prisma.sql`WHERE ((${search.status} = 'all' AND status <> 'DELETED') OR status = ${search.status}) AND ${matches}`;
    const counts: OfferCounts = { PLANNED: 0, AVAILABLE: 0, NEEDS_REVIEW: 0, EXPIRED: 0, CANCELLED: 0, DELETED: 0 };
    const groups = await tx.$queryRaw<{ status: OfferStatus; count: bigint }[]>(Prisma.sql`${base} SELECT status, count(*) FROM rows WHERE ${matches} GROUP BY status`);
    for (const group of groups) counts[group.status] = Number(group.count);
    const total = search.status === "all" ? liveTotal(counts) : counts[search.status]; const pages = Math.max(1, Math.ceil(total / PAGE_SIZE)); const page = Math.min(search.page, pages);
    const keys = await tx.$queryRaw<RowKey[]>(Prisma.sql`${base} SELECT id, source, status, "planId", eligible, allocated, available FROM rows ${where} ORDER BY array_position(${[...offerGroups]}::text[], status), sort_at DESC, id DESC, source LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`);
    const plans = await tx.expiryActionPlan.findMany({ where: { id: { in: keys.map((row) => row.planId) }, organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId }, select: stockSelect });
    const offers = await tx.redistributionOffer.findMany({ where: { id: { in: keys.filter((row) => row.source === "offer").map((row) => row.id) }, organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId } });
    const allergens = await batchAllergens(tx, { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId }, plans.map((plan) => plan.batchId));
    const planMap = new Map(plans.map((plan) => [plan.id, plan])); const offerMap = new Map(offers.map((offer) => [offer.id, offer]));
    const location = await tx.restaurantLocation.findUniqueOrThrow({ where: { id: fresh.locationId }, select: { name: true, addressLine1: true, addressLine2: true, town: true, postcode: true, collectionPhone: true } });
    const address = location.addressLine1 && location.town && location.postcode ? { addressLine1: location.addressLine1, addressLine2: location.addressLine2, town: location.town, postcode: location.postcode, collectionPhone: location.collectionPhone } : null;
    return { search: { ...search, page }, total, pages, counts, locationId: fresh.locationId, locationName: location.name, address, timeZone: fresh.timeZone, currency: fresh.currency, canManage: fresh.canManage, asOf: at.toISOString(), items: keys.map((key) => {
      const plan = planMap.get(key.planId)!; const offer = key.source === "offer" ? offerMap.get(key.id) : undefined;
      return { id: key.id, source: key.source, status: key.status, stock: stockView(plan, key, allergens.get(plan.batchId), at.toISOString(), fresh.timeZone), quantity: offer?.quantity.toFixed() ?? new Decimal(key.available).toFixed(), mode: offer?.mode ?? null, audience: offer?.audience ?? null, priceMinor: offer?.priceMinor ?? 0, currency: offer?.currency ?? fresh.currency, collectionStart: offer?.collectionStart.toISOString() ?? null, collectionEnd: offer?.collectionEnd.toISOString() ?? null, notes: offer?.notes ?? plan.notes };
    }) };
  }, { isolationLevel: "RepeatableRead" });
}

export async function listCandidates(context: InventoryContext, q: string, requestedPage: number, planId?: string) {
  return getDb().$transaction(async (tx) => {
    const fresh = await freshContext(context, tx); const at = new Date(); const base = facts(fresh, at);
    const where = Prisma.sql`WHERE kind = 'REDISTRIBUTE' AND plan_status IN ('PLANNED', 'IN_PROGRESS') AND (${planId ?? ""} = '' OR "planId" = ${planId ?? null}::uuid) AND strpos(lower(search_text), lower(${q})) > 0`;
    const [{ count }] = await tx.$queryRaw<{ count: bigint }[]>(Prisma.sql`${base} SELECT count(*) FROM facts ${where}`);
    const pages = Math.max(1, Math.ceil(Number(count) / PAGE_SIZE)); const page = Math.min(requestedPage, pages);
    const rows = await tx.$queryRaw<Fact[]>(Prisma.sql`${base} SELECT "planId", eligible, allocated, available FROM facts ${where} ORDER BY due_at, "planId" LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`);
    const plans = await tx.expiryActionPlan.findMany({ where: { id: { in: rows.map((row) => row.planId) }, organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId }, select: stockSelect });
    const map = new Map(plans.map((plan) => [plan.id, plan]));
    const allergens = await batchAllergens(tx, { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId }, plans.map((plan) => plan.batchId));
    return { items: rows.map((row) => { const plan = map.get(row.planId)!; return stockView(plan, row, allergens.get(plan.batchId), at.toISOString(), fresh.timeZone); }), page, pages, total: Number(count), locationId: fresh.locationId, timeZone: fresh.timeZone, currency: fresh.currency };
  }, { isolationLevel: "RepeatableRead" });
}

/** Products whose planned or offered food is held back only until someone reads a label. */
export async function allergensHoldingOffers(tx: Prisma.TransactionClient, scope: Pick<InventoryContext, "organisationId" | "locationId">, at: Date) {
  return tx.$queryRaw<{ productId: string; name: string }[]>(Prisma.sql`${facts(scope, at)} SELECT product_id AS "productId", product_name AS name FROM facts
    WHERE kind = 'REDISTRIBUTE' AND plan_status IN ('PLANNED', 'IN_PROGRESS') AND NOT allergens_confirmed AND due_at > ${at} AND eligible::numeric > 0
      AND date_type <> 'UNKNOWN' AND (printed_deadline_at IS NULL OR printed_deadline_at > ${at})
    GROUP BY product_id, product_name ORDER BY min(due_at), product_id`);
}

async function serializable<T>(run: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await getDb().$transaction(run, { isolationLevel: "Serializable" }); }
    catch (error) {
      if (error && typeof error === "object" && "code" in error && ["P2034", "P2002"].includes(String(error.code))) {
        if (attempt < 2) continue;
        throw new InventoryError(409, "Stock or offers changed while saving. Reload and try again.");
      }
      throw error;
    }
  }
}
export async function createOffer(context: InventoryContext, input: OfferInput) {
  const hash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  return serializable(async (tx) => {
    const fresh = await freshContext(context, tx, true);
    if (fresh.locationId !== input.expectedLocationId) throw new InventoryError(409, "The restaurant changed. Reopen Create offer.");
    const scope = { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId };
    const replay = await tx.redistributionOffer.findUnique({ where: { organisationId_restaurantLocationId_requestKey: { ...scope, requestKey: input.requestKey } } });
    if (replay) {
      if (replay.payloadHash !== hash) throw new InventoryError(409, "This request was already used for a different offer.");
      if (replay.deletedAt) throw new InventoryError(409, "This offer was deleted. Restore it from Deleted or reopen Create offer to make a new offer.");
      return { id: replay.id, replayed: true };
    }
    const at = new Date();
    const plan = await tx.expiryActionPlan.findFirst({ where: { id: input.planId, ...scope }, select: stockSelect });
    if (!plan) throw new InventoryError(404, "Redistribution plan not found.");
    const [fact] = await tx.$queryRaw<Fact[]>(Prisma.sql`${facts(fresh, at)} SELECT "planId", eligible, allocated, available FROM facts WHERE "planId" = ${plan.id}::uuid`);
    validateOffer(input, stockView(plan, fact, (await batchAllergens(tx, scope, [plan.batchId])).get(plan.batchId), at.toISOString(), fresh.timeZone), at.toISOString(), fresh.timeZone);
    const offer = await tx.redistributionOffer.create({ data: { ...scope, batchId: plan.batchId, planId: plan.id, planRevision: plan.revision, unit: plan.unit, quantity: input.quantity, mode: input.mode, audience: input.audience, priceMinor: input.priceMinor, currency: fresh.currency, collectionStart: new Date(input.collectionStart), collectionEnd: new Date(input.collectionEnd), notes: input.notes, requestKey: input.requestKey, payloadHash: hash, createdBy: fresh.userId }, select: { id: true } });
    return { id: offer.id, replayed: false };
  });
}
export async function cancelOffer(context: InventoryContext, id: string) {
  return serializable(async (tx) => {
    const fresh = await freshContext(context, tx, true);
    const offer = await tx.redistributionOffer.findFirst({ where: { id, organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId, deletedAt: null }, select: { id: true, status: true } });
    if (!offer) throw new InventoryError(404, "Offer not found.");
    if (offer.status !== "CANCELLED") await tx.redistributionOffer.update({ where: { id: offer.id }, data: { status: "CANCELLED", cancelledBy: fresh.userId, cancelledAt: new Date() } });
    return { id: offer.id };
  });
}

export async function deleteOffer(context: InventoryContext, id: string) {
  return serializable(async (tx) => {
    const fresh = await freshContext(context, tx, true);
    const offer = await tx.redistributionOffer.findFirst({ where: { id, organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId }, select: { id: true, deletedAt: true } });
    if (!offer) throw new InventoryError(404, "Offer not found.");
    if (!offer.deletedAt) await tx.redistributionOffer.update({ where: { id: offer.id }, data: { deletedAt: new Date(), deletedBy: fresh.userId } });
    return { id: offer.id };
  });
}

export async function restoreOffer(context: InventoryContext, id: string) {
  return serializable(async (tx) => {
    const fresh = await freshContext(context, tx, true);
    const scope = { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId };
    const offer = await tx.redistributionOffer.findFirst({ where: { id, ...scope } });
    if (!offer) throw new InventoryError(404, "Offer not found.");
    if (!offer.deletedAt) return { id: offer.id };
    const at = new Date();
    // Historical offers do not allocate stock. Live ones must compete with current allocations.
    if (offer.status === "AVAILABLE" && offer.collectionEnd > at) {
      const plan = await tx.expiryActionPlan.findFirst({ where: { id: offer.planId, ...scope }, select: stockSelect });
      if (!plan) throw new InventoryError(404, "Redistribution plan not found.");
      const [fact] = await tx.$queryRaw<Fact[]>(Prisma.sql`${facts(fresh, at)} SELECT "planId", eligible, allocated, available FROM facts WHERE "planId" = ${plan.id}::uuid`);
      validateOffer({ expectedLocationId: fresh.locationId, planId: plan.id, expectedRevision: plan.revision, requestKey: offer.requestKey, quantity: offer.quantity.toFixed(), mode: offer.mode, audience: offer.audience, priceMinor: offer.priceMinor, collectionStart: offer.collectionStart.toISOString(), collectionEnd: offer.collectionEnd.toISOString(), notes: offer.notes }, stockView(plan, fact, (await batchAllergens(tx, scope, [plan.batchId])).get(plan.batchId), at.toISOString(), fresh.timeZone), at.toISOString(), fresh.timeZone, true);
    }
    await tx.redistributionOffer.update({ where: { id: offer.id }, data: { deletedAt: null, deletedBy: null } });
    return { id: offer.id };
  });
}
