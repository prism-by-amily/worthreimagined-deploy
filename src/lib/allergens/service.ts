import "server-only";
import { Prisma, type ProductAllergenCheck } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { retainedStock } from "@/lib/expiry/list";
import { locationContext, type InventoryContext } from "@/lib/inventory/context";
import { InventoryError } from "@/lib/inventory/errors";
import { Decimal } from "@/lib/inventory/quantities";
import { hash, stockTransaction } from "@/lib/stock/transaction";
import { ALLERGEN_PAGE_SIZE, allergenGroups, allergenLabel, allergens, allergenStatus, MAX_ALLERGEN_BATCHES, sameLabel, type AllergenGroup, type AllergenInput, type AllergenListing, type AllergenSearch, type BatchMatch, type ProductAllergens } from "./allergens";
import { allergenJoins, allergensConfirmed } from "./batches";

type Tx = Prisma.TransactionClient;

async function managerContext(context: InventoryContext, tx: Tx) {
  const fresh = await locationContext(context.userId, context.locationId, tx);
  if (fresh.organisationId !== context.organisationId) throw new InventoryError(409, "The restaurant changed. Reload this page.");
  return fresh;
}

async function readProduct(tx: Tx, fresh: InventoryContext, productId: string): Promise<ProductAllergens> {
  const scope = { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId };
  const product = await tx.product.findFirst({ where: { id: productId, organisationId: fresh.organisationId, archivedAt: null }, select: { id: true, name: true, brand: true, allergens: true } });
  if (!product) throw new InventoryError(404, "Product not found.");
  const { activeContainers, retained } = retainedStock(scope);
  const [location, checks, batches] = await Promise.all([
    tx.restaurantLocation.findUniqueOrThrow({ where: { id: fresh.locationId }, select: { name: true } }),
    tx.productAllergenCheck.findMany({ where: { productId, organisationId: fresh.organisationId }, orderBy: { revision: "desc" }, take: 50 }),
    tx.inventoryBatch.findMany({
      where: { ...scope, productId, AND: [retained] }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: MAX_ALLERGEN_BATCHES + 1,
      select: {
        id: true, internalCode: true, manufacturerBatchNumber: true, trackingMode: true, unit: true, bulkAvailableQuantity: true, bulkQuarantinedQuantity: true, dateType: true, printedExpiryDate: true,
        receipt: { select: { receivedAt: true } }, allergenChecks: { orderBy: { id: "desc" }, take: 1, select: { checkId: true, detailsRevision: true, check: { select: { detailsRevision: true } } } },
      },
    }),
  ]);
  const remaining = new Map((await tx.inventoryContainer.groupBy({ by: ["batchId"], where: { ...activeContainers, batchId: { in: batches.map((batch) => batch.id) } }, _sum: { remainingQuantity: true } })).map((row) => [row.batchId, row._sum.remainingQuantity]));
  const [current] = checks, verified = checks.filter((check) => check.status === "VERIFIED"), labelOf = (check: ProductAllergenCheck) => check.status === "VERIFIED" ? allergenLabel(check) : null;
  // One entry per different label, newest first, and never the current one.
  const earlier: ProductAllergens["earlier"] = [], seen = current?.status === "VERIFIED" ? [allergenLabel(current)] : [];
  for (const check of verified) {
    const label = allergenLabel(check);
    if (seen.some((other) => sameLabel(other, label))) continue;
    seen.push(label); earlier.push({ id: check.id, label, recordedAt: check.recordedAt.toISOString() });
  }
  return {
    id: product.id, name: product.name, brand: product.brand, locationId: fresh.locationId, locationName: location.name, timeZone: fresh.timeZone, revision: current?.revision ?? 0,
    current: current ? { id: current.id, status: current.status, label: labelOf(current), evidence: current.evidence, recordedAt: current.recordedAt.toISOString() } : null,
    recorded: !verified.length && Array.isArray(product.allergens) && product.allergens.length ? product.allergens.filter((item): item is string => typeof item === "string") : null,
    earlier,
    batches: batches.slice(0, MAX_ALLERGEN_BATCHES).map((batch) => {
      const match = batch.allergenChecks[0] ?? null, confirmed = allergenStatus(current ?? null, match) === "CONFIRMED";
      return {
        id: batch.id, label: batch.manufacturerBatchNumber ?? batch.internalCode, receivedAt: batch.receipt.receivedAt.toISOString(), unit: batch.unit, dateType: batch.dateType, printedDate: batch.printedExpiryDate?.toISOString() ?? null,
        remaining: batch.trackingMode === "BULK" ? batch.bulkAvailableQuantity.plus(batch.bulkQuarantinedQuantity).toFixed() : new Decimal(remaining.get(batch.id) ?? 0).toFixed(),
        match: !confirmed ? null : match!.check!.detailsRevision === current.detailsRevision ? "CURRENT" : earlierId(checks, earlier, match!.checkId!),
      };
    }),
    moreBatches: batches.length > MAX_ALLERGEN_BATCHES,
    history: checks.slice(0, 10).map((check) => ({ revision: check.revision, status: check.status, label: labelOf(check), evidence: check.evidence, recordedAt: check.recordedAt.toISOString() })),
  };
}
/** Several old checks can say the same thing; the page offers one of them. */
function earlierId(checks: ProductAllergenCheck[], earlier: ProductAllergens["earlier"], checkId: string) {
  const check = checks.find((row) => row.id === checkId);
  return (check && earlier.find((row) => sameLabel(row.label, allergenLabel(check)))?.id) ?? checkId;
}

export async function getProductAllergens(context: InventoryContext, productId: string): Promise<ProductAllergens> {
  return getDb().$transaction(async (tx) => readProduct(tx, await managerContext(context, tx), productId), { isolationLevel: "RepeatableRead" });
}

/** Records which check each batch's label matches. Only changes are written, so sending the same list again adds nothing. */
async function matchBatches(tx: Tx, fresh: InventoryContext, productId: string, current: Pick<ProductAllergenCheck, "id" | "detailsRevision">, batches: BatchMatch[]) {
  if (!batches.length) return;
  const scope = { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId };
  const found = new Map((await tx.inventoryBatch.findMany({ where: { ...scope, productId, id: { in: batches.map((batch) => batch.id) } }, select: { id: true, allergenChecks: { orderBy: { id: "desc" }, take: 1, select: { checkId: true, detailsRevision: true, check: { select: { detailsRevision: true } } } } } })).map((batch) => [batch.id, batch.allergenChecks[0] ?? null]));
  if (found.size !== batches.length) throw new InventoryError(404, "One of these batches isn’t in stock here. Reload this page.");
  const earlierIds = [...new Set(batches.flatMap((batch) => batch.match && batch.match !== "CURRENT" ? [batch.match] : []))];
  if (earlierIds.length && await tx.productAllergenCheck.count({ where: { id: { in: earlierIds }, productId, organisationId: fresh.organisationId, status: "VERIFIED" } }) !== earlierIds.length) throw new InventoryError(404, "That earlier label isn’t recorded for this product. Reload this page.");
  const rows = batches.flatMap((batch) => {
    const last = found.get(batch.id) ?? null, known = last && last.detailsRevision === current.detailsRevision ? last : null;
    const same = batch.match === null ? !known?.checkId : batch.match === "CURRENT" ? known?.check?.detailsRevision === current.detailsRevision : known?.checkId === batch.match;
    return same ? [] : [{ ...scope, batchId: batch.id, productId, checkId: batch.match === "CURRENT" ? current.id : batch.match, detailsRevision: current.detailsRevision, recordedBy: fresh.userId }];
  });
  if (rows.length) await tx.batchAllergenCheck.createMany({ data: rows });
}

type LastCheck = Pick<ProductAllergenCheck, "revision" | "detailsRevision"> | null;
/** Puts a product on hold: every batch is un-confirmed and its offers are hidden, at every restaurant. */
export async function recordHold(tx: Tx, fresh: InventoryContext, productId: string, last: LastCheck, hold: { evidence: string; requestKey: string; payloadHash: string }) {
  const check = await tx.productAllergenCheck.create({ data: {
    organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId, productId, revision: (last?.revision ?? 0) + 1, detailsRevision: (last?.detailsRevision ?? 0) + 1,
    status: "ON_HOLD", contains: [], mayContain: [], details: null, ...hold, recordedBy: fresh.userId,
  } });
  await tx.product.update({ where: { id: productId }, data: { allergenVerification: "UNVERIFIED" } });
  return check;
}

export async function saveProductAllergens(context: InventoryContext, productId: string, input: AllergenInput): Promise<ProductAllergens> {
  const { requestKey, ...content } = input, payloadHash = hash({ productId, ...content });
  return stockTransaction(context, input.expectedLocationId, async (tx, fresh) => {
    if (!fresh.canManage) throw new InventoryError(403, "Only a manager can check allergens.");
    const product = await tx.product.findFirst({ where: { id: productId, organisationId: fresh.organisationId, archivedAt: null }, select: { id: true } });
    if (!product) throw new InventoryError(404, "Product not found.");
    const replay = await tx.productAllergenCheck.findUnique({ where: { organisationId_requestKey: { organisationId: fresh.organisationId, requestKey } } });
    if (replay) {
      if (replay.payloadHash !== payloadHash) throw new InventoryError(409, "This request was already used for a different check. Reload this page.");
      return readProduct(tx, fresh, productId);
    }
    const last = await tx.productAllergenCheck.findFirst({ where: { productId, organisationId: fresh.organisationId }, orderBy: { revision: "desc" } });
    if ((last?.revision ?? 0) !== input.expectedRevision) throw new InventoryError(409, "Someone else changed these allergens. Reload to see the latest before saving.");
    if (input.action === "BATCHES") {
      if (last?.status !== "VERIFIED") throw new InventoryError(409, "Check the product’s label before confirming its batches.");
      await matchBatches(tx, fresh, productId, last, input.batches);
      return readProduct(tx, fresh, productId);
    }
    if (input.action === "HOLD") {
      await recordHold(tx, fresh, productId, last, { evidence: input.evidence, requestKey, payloadHash });
      return readProduct(tx, fresh, productId);
    }
    const unchanged = last?.status === "VERIFIED" && sameLabel(allergenLabel(last), input.label);
    const check = await tx.productAllergenCheck.create({ data: {
      organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId, productId, revision: (last?.revision ?? 0) + 1,
      detailsRevision: unchanged ? last.detailsRevision : (last?.detailsRevision ?? 0) + 1,
      status: "VERIFIED", ...input.label, evidence: input.evidence, requestKey, payloadHash, recordedBy: fresh.userId,
    } });
    // The catalogue copy keeps delivery snapshots in step. Nothing reads it to decide whether food is safe to offer.
    await tx.product.update({ where: { id: productId }, data: {
      allergenVerification: "VERIFIED",
      allergens: allergens.flatMap(({ code, name }) => input.label.contains.includes(code) ? [name] : input.label.mayContain.includes(code) ? [`May contain ${name.toLowerCase()}`] : []),
    } });
    await matchBatches(tx, fresh, productId, check, input.batches);
    return readProduct(tx, fresh, productId);
  }, "read");
}

type ListRow = { id: string; name: string; brand: string | null; group: AllergenGroup; status: "VERIFIED" | "ON_HOLD" | null; contains: string[] | null; mayContain: string[] | null; details: string | null; evidence: string | null; recordedAt: Date | null; batches: number; waiting: number };
const viewGroups = { all: [...allergenGroups], hold: ["HOLD"], check: ["CHECK"], checked: ["CHECKED"] } satisfies Record<AllergenSearch["view"], AllergenGroup[]>;

/** Every product, with the ones that need a label read first. Batch numbers are this restaurant's only. */
export async function listProductAllergens(context: InventoryContext, search: AllergenSearch): Promise<AllergenListing> {
  return getDb().$transaction(async (tx) => {
    const fresh = await managerContext(context, tx);
    const base = Prisma.sql`WITH products_here AS (
      SELECT p.id, p.name, p.brand, c.status::text AS status, c.contains, c.may_contain AS "mayContain", c.details, c.evidence, c.recorded_at AS "recordedAt", s.batches, s.waiting,
        CASE WHEN c.status = 'ON_HOLD' THEN 'HOLD' WHEN s.waiting > 0 THEN 'CHECK' WHEN c.status = 'VERIFIED' THEN 'CHECKED' ELSE 'LATER' END AS "group"
      FROM products p
      LEFT JOIN LATERAL (
        SELECT * FROM product_allergen_checks x WHERE x.product_id = p.id AND x.organisation_id = p.organisation_id ORDER BY x.revision DESC LIMIT 1
      ) c ON true
      CROSS JOIN LATERAL (
        SELECT count(*)::int AS batches, count(*) FILTER (WHERE NOT ${allergensConfirmed})::int AS waiting
        FROM inventory_batches b ${allergenJoins}
        WHERE b.product_id = p.id AND b.organisation_id = p.organisation_id AND b.restaurant_location_id = ${fresh.locationId}::uuid
          AND (b.bulk_available_quantity > 0 OR b.bulk_quarantined_quantity > 0 OR EXISTS (
            SELECT 1 FROM inventory_containers i WHERE i.batch_id = b.id AND i.organisation_id = b.organisation_id AND i.restaurant_location_id = b.restaurant_location_id
              AND i.disposition IN ('ACCEPTED', 'QUARANTINED') AND i.state NOT IN ('CONSUMED', 'DISCARDED') AND i.remaining_quantity > 0))
      ) s
      WHERE p.organisation_id = ${fresh.organisationId}::uuid AND p.archived_at IS NULL AND strpos(lower(concat_ws(' ', p.name, p.brand, p.barcode)), lower(${search.q})) > 0
    )`;
    const counts: AllergenListing["counts"] = { HOLD: 0, CHECK: 0, CHECKED: 0, LATER: 0 };
    for (const row of await tx.$queryRaw<{ group: AllergenGroup; count: number }[]>(Prisma.sql`${base} SELECT "group", count(*)::int AS count FROM products_here GROUP BY 1`)) counts[row.group] = row.count;
    const shown = viewGroups[search.view], total = shown.reduce((sum, group) => sum + counts[group], 0);
    const pages = Math.max(1, Math.ceil(total / ALLERGEN_PAGE_SIZE)), page = Math.min(search.page, pages);
    const rows = await tx.$queryRaw<ListRow[]>(Prisma.sql`${base} SELECT * FROM products_here WHERE "group" = ANY(${shown}::text[]) ORDER BY array_position(${[...allergenGroups]}::text[], "group"), lower(name), id LIMIT ${ALLERGEN_PAGE_SIZE} OFFSET ${(page - 1) * ALLERGEN_PAGE_SIZE}`);
    const location = await tx.restaurantLocation.findUniqueOrThrow({ where: { id: fresh.locationId }, select: { name: true } });
    return {
      search: { ...search, page }, counts, total, pages, locationId: fresh.locationId, locationName: location.name, timeZone: fresh.timeZone,
      items: rows.map(({ contains, mayContain, details, evidence, recordedAt, ...row }) => ({
        ...row, label: row.status === "VERIFIED" ? allergenLabel({ contains: contains ?? [], mayContain: mayContain ?? [], details }) : null,
        reason: row.status === "ON_HOLD" ? evidence : null, checkedAt: recordedAt?.toISOString() ?? null,
      })),
    };
  }, { isolationLevel: "RepeatableRead" });
}
