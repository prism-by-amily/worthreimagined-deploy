import "server-only";
import { Temporal } from "@js-temporal/polyfill";
import { Prisma } from "@/generated/prisma/client";
import type { InventoryContext } from "@/lib/inventory/context";
import { uuid } from "@/lib/inventory/validation";
import { InventoryError } from "@/lib/inventory/errors";
import { aggregateObservations, instant, movementTypes, object, only } from "./domain";
import { scope, stockTransaction } from "./transaction";
import type { Lot } from "./fefo";
import { OUTLOOK_MAX_AGE_DAYS, OUTLOOK_WINDOW_DAYS, stockOutlook, type StockNow } from "./outlook";
import { outlookFilters, outlookRow, outlookSorts, selectOutlook, type OutlookFilter, type OutlookSort } from "./outlook-list";
import { SURPLUS_HISTORY_DAYS, surplusAdvice } from "./surplus";
import { batchAllergens } from "@/lib/allergens/batches";
import { BUSY_FACTORS, forecastable, surplusItem, type BatchFacts, type SurplusView } from "./surplus-list";
import { INGREDIENT_PAGE_SIZE } from "./ingredient-selection";
import { buildCountPlan, type CountArea } from "./count-plan";

export function pageNumber(search: URLSearchParams) {
  const n = Number(search.get("page") ?? "1");
  if (!Number.isSafeInteger(n) || n < 1 || n > 10000) throw new InventoryError(422, "Choose a valid page.");
  return n;
}
function startOfToday(timeZone: string) {
  return new Date(Temporal.Now.zonedDateTimeISO(timeZone).startOfDay().epochMilliseconds);
}
function range(search: URLSearchParams) {
  const from = search.get("from"), to = search.get("to");
  const start = from ? instant(from) : undefined, end = to ? instant(to) : undefined;
  if (start && end && start >= end) throw new InventoryError(422, "Period end must follow its start.");
  return { start, end };
}
export async function stockOptions(c: InventoryContext, search: URLSearchParams) {
  return stockTransaction(c, c.locationId, async (tx, fresh) => {
    const s = scope(fresh), q = (search.get("q") ?? "").trim().slice(0,150), page = pageNumber(search), asOf = new Date();
    const categoryId = search.get("categoryId");
    const base: Prisma.ProductWhereInput = { organisationId: fresh.organisationId, batches: { some: s } };
    const [categories, storage, policies, lastChecks] = await Promise.all([
      tx.productCategory.findMany({ where: { organisationId: fresh.organisationId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      tx.storageLocation.findMany({ where: s, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      tx.ingredientCheckPolicy.findMany({ where: s }),
      tx.consumptionObservation.groupBy({ by: ["productId"], where: s, _max: { endAt: true } }),
    ]);
    const frequency = new Map(policies.map(policy => [policy.productId, policy.frequencyHours]));
    const checked = new Map(lastChecks.map(check => [check.productId, check._max.endAt]));
    const where: Prisma.ProductWhereInput = { ...base, ...(categoryId ? { categoryId: uuid(categoryId, "category") } : {}), ...(q ? { name: { contains: q, mode: "insensitive" } } : {}) };
    const [products, total, all] = await Promise.all([
      tx.product.findMany({ where, select: { id: true, name: true, categoryId: true }, orderBy: [{ name: "asc" }, { id: "asc" }], take: INGREDIENT_PAGE_SIZE, skip: (page-1)*INGREDIENT_PAGE_SIZE }),
      tx.product.count({ where }), tx.product.count({ where: base }),
    ]);
    return { products: products.map(p => ({ ...p, frequencyHours: frequency.get(p.id) ?? null, lastCheck: checked.get(p.id) ?? null })), categories, storage, total, page, summary: { all }, canWrite: fresh.canRegisterStock, canManage: fresh.canManage, access: fresh.access, locationId: fresh.locationId, timeZone: fresh.timeZone, asOf: asOf.toISOString() };
  }, "read");
}
export async function balances(c: InventoryContext, search: URLSearchParams) {
  return stockTransaction(c, c.locationId, async (tx, fresh) => {
    const page = pageNumber(search), q = (search.get("q") ?? "").slice(0,150);
    const productId = search.get("productId"), categoryId = search.get("categoryId"), storageId = search.get("storageId"), expiry = search.get("expiry");
    const where: Prisma.InventoryBatchWhereInput = { ...scope(fresh), ...(productId ? { productId: uuid(productId,"ingredient") } : {}), ...(categoryId ? { product: { categoryId: uuid(categoryId,"category") } } : {}), ...(q ? { OR: [{ product: { name: { contains: q, mode: "insensitive" } } }, { manufacturerBatchNumber: { contains: q, mode: "insensitive" } }, { internalCode: { contains: q, mode: "insensitive" } }] } : {}) };
    if (storageId) where.AND = [{ OR: [{ storageLocationId: uuid(storageId,"storage") }, { quarantineStorageLocationId: storageId }, { containers: { some: { storageLocationId: storageId } } }] }];
    if (expiry) {
      if (!["expired", "next7", "unknown"].includes(expiry)) throw new InventoryError(422, "Choose a valid expiry filter.");
      const deadline = expiry === "unknown" ? null : expiry === "expired" ? { lte: new Date() } : { gt: new Date(), lte: new Date(Date.now()+7*86400000) };
      where.AND = [...(Array.isArray(where.AND) ? where.AND : []), { OR: [{ trackingMode: "BULK", printedDeadlineAt: deadline }, { trackingMode: "PACKAGED", containers: { some: { effectiveDeadlineAt: deadline } } }] }];
    }
    const [items, total] = await Promise.all([tx.inventoryBatch.findMany({ where, include: { product: { select: { id: true, name: true, categoryId: true } }, storage: { select: { name: true } }, quarantineStorage: { select: { name: true } }, containers: { orderBy: { serial: "asc" } } }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: 25, skip: (page-1)*25 }), tx.inventoryBatch.count({ where })]);
    if (fresh.access === "MANAGER") return { items, total, page };
    // Staff record waste against a batch or container but never see amounts, so counts stay blind.
    // Empty containers are left out: nothing can be used or wasted from them.
    return { items: items.map(batch => ({ ...batch, bulkAvailableQuantity: null, bulkQuarantinedQuantity: null,
      containers: batch.containers.filter(container => container.remainingQuantity.gt(0)).map(container => ({ ...container, remainingQuantity: null, initialQuantity: null })) })), total, page };
  }, "read");
}
// Staff see only what they recorded since local midnight, without running balances.
const ownMovementsSince = (c: InventoryContext) => c.access === "MANAGER" ? null : startOfToday(c.timeZone);
const movementBatch = { select: { productId: true, internalCode: true, manufacturerBatchNumber: true, product: { select: { name: true } } } } as const;
const MOVEMENT_PAGE_SIZE = 50;

/**
 * The ledger keeps one receipt entry per pack. Here a delivery is one line per batch and
 * bucket, grouped before paging so a delivery never splits across pages. Every other
 * movement stays its own line. `packs` is the number of entries behind the line.
 */
export async function movementHistory(c: InventoryContext, search: URLSearchParams) {
  return stockTransaction(c, c.locationId, async (tx, fresh) => {
    const page = pageNumber(search), q = (search.get("q") ?? "").slice(0,150), type = search.get("type"), productId = search.get("productId"), { start, end } = range(search);
    if (type && !movementTypes.includes(type as typeof movementTypes[number])) throw new InventoryError(422, "Choose a valid movement type.");
    const since = ownMovementsSince(fresh);
    const matches = (column: Prisma.Sql) => Prisma.sql`strpos(lower(${column}), lower(${q})) > 0`;
    const lines = Prisma.sql`
      SELECT min(m.id::text) AS id, count(*)::int AS packs, sum(m.quantity) AS quantity,
        CASE WHEN bool_and(m.previous_stock_quantity IS NOT NULL) THEN min(m.previous_stock_quantity) END AS previous,
        CASE WHEN bool_and(m.updated_stock_quantity IS NOT NULL) THEN max(m.updated_stock_quantity) END AS updated,
        max(m.occurred_at) AS occurred, max(m.recorded_at) AS recorded, min(p.name) AS name
      FROM stock_movements m
      JOIN inventory_batches b ON b.id = m.batch_id AND b.organisation_id = m.organisation_id AND b.restaurant_location_id = m.restaurant_location_id
      JOIN products p ON p.id = b.product_id AND p.organisation_id = b.organisation_id
      WHERE m.organisation_id = ${fresh.organisationId}::uuid AND m.restaurant_location_id = ${fresh.locationId}::uuid
        ${since ? Prisma.sql`AND m.recorded_by = ${fresh.userId} AND m.recorded_at >= ${since}` : Prisma.empty}
        ${type ? Prisma.sql`AND m.transaction_type = ${type}::"StockTransactionType"` : Prisma.empty}
        ${productId ? Prisma.sql`AND b.product_id = ${uuid(productId,"ingredient")}::uuid` : Prisma.empty}
        ${start ? Prisma.sql`AND m.occurred_at >= ${start}` : Prisma.empty}
        ${end ? Prisma.sql`AND m.occurred_at <= ${end}` : Prisma.empty}
        ${q ? Prisma.sql`AND (${matches(Prisma.sql`m.reference_id`)} OR ${matches(Prisma.sql`m.reason`)} OR ${matches(Prisma.sql`p.name`)} OR ${matches(Prisma.sql`b.manufacturer_batch_number`)})` : Prisma.empty}
      GROUP BY m.batch_id, m.to_bucket, CASE WHEN m.transaction_type = 'PURCHASE_RECEIPT' THEN NULL ELSE m.id END`;
    const [{ total }] = await tx.$queryRaw<{ total: number }[]>(Prisma.sql`SELECT count(*)::int AS total FROM (${lines}) lines`);
    const rows = await tx.$queryRaw<{ id: string; packs: number; quantity: Prisma.Decimal; previous: Prisma.Decimal | null; updated: Prisma.Decimal | null }[]>(Prisma.sql`
      SELECT id, packs, quantity, previous, updated FROM (${lines}) lines
      ORDER BY occurred DESC, recorded DESC, name, updated DESC NULLS LAST, id LIMIT ${MOVEMENT_PAGE_SIZE} OFFSET ${(page-1)*MOVEMENT_PAGE_SIZE}`);
    const movements = new Map((await tx.stockMovement.findMany({ where: { ...scope(fresh), id: { in: rows.map(row => row.id) } }, include: { batch: movementBatch } })).map(movement => [movement.id, movement]));
    const items = rows.map(row => {
      const movement = movements.get(row.id)!;
      return { ...movement, packs: row.packs, packQuantity: movement.quantity, quantity: row.quantity,
        previousStockQuantity: since ? null : row.previous, updatedStockQuantity: since ? null : row.updated };
    });
    return { items, total, page };
  }, "read");
}

/** The individual pack entries behind one delivery line, in the order they were added. */
export async function movementPacks(c: InventoryContext, movementId: string, search: URLSearchParams) {
  return stockTransaction(c, c.locationId, async (tx, fresh) => {
    const page = pageNumber(search), since = ownMovementsSince(fresh);
    const visible: Prisma.StockMovementWhereInput = { ...scope(fresh), transactionType: "PURCHASE_RECEIPT", ...(since ? { recordedBy: fresh.userId, recordedAt: { gte: since } } : {}) };
    const line = await tx.stockMovement.findFirst({ where: { ...visible, id: uuid(movementId, "movement") }, select: { batchId: true, toBucket: true } });
    if (!line) throw new InventoryError(404, "Delivery not found.");
    const where = { ...visible, batchId: line.batchId, toBucket: line.toBucket };
    const [items, total] = await Promise.all([
      tx.stockMovement.findMany({ where, select: { id: true, quantity: true, unit: true, previousStockQuantity: true, updatedStockQuantity: true, container: { select: { serial: true } } }, orderBy: [{ previousStockQuantity: { sort: "asc", nulls: "last" } }, { id: "asc" }], skip: (page-1)*MOVEMENT_PAGE_SIZE, take: MOVEMENT_PAGE_SIZE }),
      tx.stockMovement.count({ where }),
    ]);
    return { items: since ? items.map(item => ({ ...item, previousStockQuantity: null, updatedStockQuantity: null })) : items, total, page };
  }, "read");
}
export async function reconciliationHistory(c: InventoryContext, search: URLSearchParams) {
  return stockTransaction(c,c.locationId,async(tx,fresh)=>{
    const page=pageNumber(search), status=search.get("status");
    if(status && !["DRAFT","SUBMITTED","APPROVED","CANCELLED"].includes(status))throw new InventoryError(422,"Choose a valid stock check status.");
    const where: Prisma.StockReconciliationWhereInput={...scope(fresh),...(status?{status:status as "DRAFT"|"SUBMITTED"|"APPROVED"|"CANCELLED"}:{})};
    const [items,total]=await Promise.all([tx.stockReconciliation.findMany({where,orderBy:[{createdAt:"desc"},{id:"desc"}],take:25,skip:(page-1)*25,include:{_count:{select:{items:true}}}}),tx.stockReconciliation.count({where})]);
    const ids=items.map(item=>item.id), productIds=[...new Set(items.flatMap(item=>item.productIds))];
    const [products,counted]=await Promise.all([
      tx.product.findMany({where:{organisationId:fresh.organisationId,id:{in:productIds}},select:{id:true,name:true}}),
      tx.stockReconciliationItem.groupBy({by:["reconciliationId"],where:{...scope(fresh),reconciliationId:{in:ids},actualQuantity:{not:null}},_count:{_all:true}}),
    ]);
    const names=new Map(products.map(product=>[product.id,product.name]));
    return {items:items.map(item=>({...item,productNames:item.productIds.flatMap(id=>names.get(id)??[]).sort((a,b)=>a.localeCompare(b,"en-GB")),rowCount:item._count.items,countedRows:counted.find(row=>row.reconciliationId===item.id)?._count._all??0})),total,page};
  },"read");
}
export async function consumptionHistory(c: InventoryContext, search: URLSearchParams) {
  return stockTransaction(c,c.locationId,async(tx,fresh)=>{
    const page=pageNumber(search), productId=search.get("productId"), {start,end}=range(search), period=search.get("period")??"weekly", quality=search.get("quality")??"all";
    if(!["daily","weekly","custom"].includes(period))throw new InventoryError(422,"Choose daily, weekly or custom aggregation.");
    if(!["all","ESTIMATED","NEEDS_REVIEW","BASELINE"].includes(quality))throw new InventoryError(422,"Choose a valid consumption category.");
    // The check timeline filters by count date. Other API consumers retain whole
    // observation periods; the original calculation boundaries are never changed.
    const checkTimeline=search.get("groupBy")==="ingredient";
    const where: Prisma.ConsumptionObservationWhereInput={...scope(fresh),...(productId?{productId:uuid(productId,"ingredient")}:{}),...(checkTimeline?{endAt:{...(start?{gte:start}:{}),...(end?{lte:end}:{})}}:{...(start?{startAt:{gte:start}}:{}),...(end?{endAt:{lte:end}}:{})})};
    // Category selection filters history across every page. Trends and category
    // counts still describe the full ingredient/date selection.
    const historyWhere: Prisma.ConsumptionObservationWhereInput={...where,...(quality!=="all"?{dataQuality:quality as "ESTIMATED"|"NEEDS_REVIEW"|"BASELINE"}:{})};
    const [items,total,all]=await Promise.all([tx.consumptionObservation.findMany({where:historyWhere,include:{product:{select:{name:true}}},orderBy:[{endAt:"desc"},{id:"desc"}],take:50,skip:(page-1)*50}),tx.consumptionObservation.count({where:historyWhere}),tx.consumptionObservation.findMany({where,include:{product:{select:{name:true}}},orderBy:{endAt:"asc"},take:5001})]);
    if(all.length>5000)throw new InventoryError(422,"Narrow the ingredient or date range to aggregate at most 5,000 observations.");
    const aggregation=aggregateObservations(all,period as "daily"|"weekly"|"custom",fresh.timeZone);
    const ingredientMap = new Map<string, { productId: string; unit: (typeof all)[number]["unit"]; name: string; items: typeof all }>();
    if(search.get("groupBy")==="ingredient") for(const row of all) {
      const key=`${row.productId}/${row.unit}`;
      const group=ingredientMap.get(key)??{productId:row.productId,unit:row.unit,name:row.product.name,items:[]};
      group.items.unshift(row);
      ingredientMap.set(key,group);
    }
    const ingredients=[...ingredientMap.values()].sort((a,b)=>a.name.localeCompare(b.name,"en-GB",{sensitivity:"base",numeric:true})||a.productId.localeCompare(b.productId)||a.unit.localeCompare(b.unit));
    const selected=ingredients.slice((page-1)*12,page*12), asOf=new Date();
    const current=checkTimeline && selected.length ? await stockNow(tx,fresh,asOf,[...new Set(selected.map(item=>item.productId))]) : null;
    return {...(checkTimeline?{ingredients:selected.map(ingredient=>{const now=current!(ingredient.productId,ingredient.unit),outlook=stockOutlook(ingredient.items,now,asOf,fresh.timeZone,!!start||!!end||quality!=="all");return {...ingredient,outlook,surplus:surplusAdvice(ingredient.items,now,asOf,outlook)};}),ingredientTotal:ingredients.length,ingredientPageSize:12}:{}),items,total,page,aggregation,completeness:{baseline:all.filter(o=>o.dataQuality==="BASELINE").length,estimated:all.filter(o=>o.dataQuality==="ESTIMATED").length,needsReview:all.filter(o=>o.dataQuality==="NEEDS_REVIEW").length},timeZone:fresh.timeZone};
  },"read");
}
type LotRow = { productId: string; unit: string; code: string; kind: Lot["kind"]; deadline: Date | null; arrivedAt: Date; available: Prisma.Decimal; held: Prisma.Decimal };
/**
 * Current stock by batch and deadline, for every ingredient or a chosen few, in two
 * queries. Balances already equal the last count plus later movements, so the
 * forecast never replays the ledger.
 */
async function stockNow(tx: Prisma.TransactionClient, c: InventoryContext, asOf: Date, productIds?: string[]) {
  const ids = productIds ? Prisma.sql`AND b.product_id IN (${Prisma.join(productIds.map(id => Prisma.sql`${id}::uuid`))})` : Prisma.empty;
  const batches = Prisma.sql`b.organisation_id=${c.organisationId}::uuid AND b.restaurant_location_id=${c.locationId}::uuid ${ids}`;
  const [lots, used] = await Promise.all([
    tx.$queryRaw<LotRow[]>(Prisma.sql`
      SELECT s.product_id AS "productId", s.unit::text AS unit, s.code, s.deadline, r.received_at AS "arrivedAt", s.available, s.held,
        CASE WHEN s.opened OR (s.date_type='USE_BY' AND s.deadline IS NOT NULL) THEN 'use_by'
          WHEN s.date_type='BEST_BEFORE' AND s.deadline IS NOT NULL THEN 'best_before'
          WHEN s.date_type='NOT_APPLICABLE' THEN 'none' ELSE 'unknown' END AS kind
      FROM (
        SELECT b.receipt_id, b.product_id, b.unit, b.internal_code AS code, b.date_type, b.printed_deadline_at AS deadline, false AS opened,
          b.bulk_available_quantity AS available, b.bulk_quarantined_quantity AS held
        FROM inventory_batches b
        WHERE ${batches} AND b.tracking_mode='BULK' AND (b.bulk_available_quantity > 0 OR b.bulk_quarantined_quantity > 0)
        UNION ALL
        SELECT b.receipt_id, b.product_id, b.unit, b.internal_code, b.date_type, i.effective_deadline_at,
          COALESCE(i.after_opening_deadline_at <= i.effective_deadline_at, false),
          COALESCE(SUM(i.remaining_quantity) FILTER (WHERE i.disposition='ACCEPTED'), 0),
          COALESCE(SUM(i.remaining_quantity) FILTER (WHERE i.disposition='QUARANTINED'), 0)
        FROM inventory_batches b JOIN inventory_containers i ON i.batch_id=b.id AND i.organisation_id=b.organisation_id AND i.restaurant_location_id=b.restaurant_location_id
        WHERE ${batches} AND b.tracking_mode='PACKAGED' AND i.remaining_quantity > 0
        GROUP BY b.id, i.effective_deadline_at, 7
      ) s JOIN stock_receipts r ON r.id=s.receipt_id
    `),
    // Use recorded since the last count has left those balances already. Older
    // counts are never projected, so only the recent part of the ledger is read.
    tx.$queryRaw<{ productId: string; unit: string; quantity: Prisma.Decimal }[]>(Prisma.sql`
      SELECT b.product_id AS "productId", b.unit::text AS unit, SUM(m.quantity) AS quantity
      FROM stock_movements m
      JOIN inventory_batches b ON b.id=m.batch_id AND ${batches}
      JOIN (
        SELECT product_id, unit, MAX(end_at) AS counted_at FROM consumption_observations
        WHERE organisation_id=${c.organisationId}::uuid AND restaurant_location_id=${c.locationId}::uuid GROUP BY product_id, unit
      ) l ON l.product_id=b.product_id AND l.unit=b.unit
      WHERE m.organisation_id=${c.organisationId}::uuid AND m.restaurant_location_id=${c.locationId}::uuid
        AND m.transaction_type='CONSUMPTION' AND m.affects_stock
        AND m.occurred_at > l.counted_at AND m.occurred_at > ${new Date(asOf.getTime() - OUTLOOK_MAX_AGE_DAYS * 86_400_000)}
        AND NOT EXISTS (SELECT 1 FROM stock_movements undo WHERE undo.compensates_movement_id=m.id)
      GROUP BY b.product_id, b.unit
    `),
  ]);
  const stock = new Map<string, StockNow>();
  const entry = (productId: string, unit: string) => {
    const key = `${productId}/${unit}`, found = stock.get(key) ?? { lots: [], held: new Prisma.Decimal(0), recordedUse: new Prisma.Decimal(0) };
    stock.set(key, found);
    return found;
  };
  for (const row of lots) {
    const item = entry(row.productId, row.unit);
    item.held = item.held.plus(row.held);
    if (row.available.gt(0)) item.lots.push({ code: row.code, quantity: row.available, deadline: row.deadline?.getTime() ?? null, kind: row.kind, arrivedAt: row.arrivedAt.getTime() });
  }
  for (const row of used) entry(row.productId, row.unit).recordedUse = row.quantity;
  return (productId: string, unit: string) => entry(productId, unit);
}
/** The forecast for every counted ingredient. Reads each latest check plus the forecast window, never full histories. */
async function forecasts(tx: Prisma.TransactionClient, c: InventoryContext, asOf: Date) {
  const s = scope(c);
  const latest = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT DISTINCT ON (product_id, unit) id FROM consumption_observations
    WHERE organisation_id=${c.organisationId}::uuid AND restaurant_location_id=${c.locationId}::uuid
    ORDER BY product_id, unit, end_at DESC, id DESC
  `);
  const [checks, current] = await Promise.all([
    tx.consumptionObservation.findMany({
      where: { ...s, OR: [{ id: { in: latest.map(row => row.id) } }, { startAt: { gte: new Date(asOf.getTime() - OUTLOOK_WINDOW_DAYS * 86_400_000) } }] },
      select: { id: true, productId: true, unit: true, startAt: true, endAt: true, closingQuantity: true, totalConsumptionQuantity: true, dataQuality: true, qualityFlags: true, stockout: true, product: { select: { name: true, categoryId: true } } },
    }),
    stockNow(tx, c, asOf),
  ]);
  const latestIds = new Set(latest.map(row => row.id));
  const histories = new Map<string, typeof checks>();
  for (const check of checks) {
    const key = `${check.productId}/${check.unit}`, history = histories.get(key);
    if (history) history.push(check); else histories.set(key, [check]);
  }
  return { current, latest: checks.filter(check => latestIds.has(check.id)).map(check => ({
    check, outlook: stockOutlook(histories.get(`${check.productId}/${check.unit}`)!, current(check.productId, check.unit), asOf, c.timeZone),
  })) };
}
/** Today's counts for the whole kitchen. Read only; the rota is worked out, never stored. */
export async function countPlan(c: InventoryContext) {
  return stockTransaction(c, c.locationId, async (tx, fresh) => {
    const asOf = new Date();
    return countsFrom(tx, fresh, await forecasts(tx, fresh, asOf), asOf);
  }, "read");
}
async function countsFrom(tx: Prisma.TransactionClient, fresh: InventoryContext, forecast: Awaited<ReturnType<typeof forecasts>>, asOf: Date) {
  const s = scope(fresh);
  const batches = Prisma.sql`b.organisation_id=${fresh.organisationId}::uuid AND b.restaurant_location_id=${fresh.locationId}::uuid`;
  const [policies, open, places, sizes] = await Promise.all([
    tx.ingredientCheckPolicy.findMany({ where: s, select: { productId: true, frequencyHours: true } }),
    tx.stockReconciliation.findMany({ where: { ...s, status: { in: ["DRAFT", "SUBMITTED"] } }, select: { productIds: true } }),
    // Only ingredients with stock are counted. The area holding most of their lots comes first.
    tx.$queryRaw<{ productId: string; unit: string; name: string; areaId: string | null; areaName: string | null }[]>(Prisma.sql`
      SELECT p.id AS "productId", s.unit::text AS unit, p.name, l.id AS "areaId", l.name AS "areaName"
      FROM (
        SELECT b.product_id, b.unit, b.storage_location_id AS area_id FROM inventory_batches b WHERE ${batches} AND b.tracking_mode='BULK' AND b.bulk_available_quantity > 0
        UNION ALL
        SELECT b.product_id, b.unit, b.quarantine_storage_location_id FROM inventory_batches b WHERE ${batches} AND b.tracking_mode='BULK' AND b.bulk_quarantined_quantity > 0
        UNION ALL
        SELECT b.product_id, b.unit, i.storage_location_id FROM inventory_batches b
        JOIN inventory_containers i ON i.batch_id=b.id AND i.organisation_id=b.organisation_id AND i.restaurant_location_id=b.restaurant_location_id
        WHERE ${batches} AND b.tracking_mode='PACKAGED' AND i.remaining_quantity > 0
      ) s JOIN products p ON p.id=s.product_id LEFT JOIN storage_locations l ON l.id=s.area_id
      GROUP BY p.id, s.unit, p.name, l.id, l.name ORDER BY p.id, l.id IS NULL, COUNT(*) DESC, l.name
    `),
    // A check lists every batch and container an ingredient has ever had here.
    tx.$queryRaw<{ productId: string; batches: number; rows: number }[]>(Prisma.sql`
      SELECT b.product_id AS "productId", COUNT(DISTINCT b.id)::int AS batches, SUM(CASE WHEN b.tracking_mode='BULK' THEN 2 WHEN i.id IS NULL THEN 0 ELSE 1 END)::int AS rows
      FROM inventory_batches b LEFT JOIN inventory_containers i ON b.tracking_mode='PACKAGED' AND i.batch_id=b.id AND i.organisation_id=b.organisation_id AND i.restaurant_location_id=b.restaurant_location_id
      WHERE ${batches} GROUP BY b.product_id
    `),
  ]);
  const counted = new Map(forecast.latest.map(row => [`${row.check.productId}/${row.check.unit}`, row]));
  const hours = new Map(policies.map(row => [row.productId, row.frequencyHours])), size = new Map(sizes.map(row => [row.productId, row]));
  const stocked = new Map<string, { unit: string; name: string; areas: CountArea[] }>();
  for (const row of places) {
    const item = stocked.get(row.productId) ?? { unit: row.unit, name: row.name, areas: [] };
    stocked.set(row.productId, item);
    if (row.areaId && !item.areas.some(area => area.id === row.areaId)) item.areas.push({ id: row.areaId, name: row.areaName! });
  }
  const items = [...stocked].map(([productId, { unit, name, areas }]) => {
    const last = counted.get(`${productId}/${unit}`), { batches: lots = 1, rows = 1 } = size.get(productId) ?? {};
    return { productId, name, areas, lots: forecast.current(productId, unit).lots, outlook: last?.outlook ?? null, lastCheck: last?.check.endAt ?? null, everyHours: hours.get(productId) ?? null, batches: lots, rows };
  });
  return buildCountPlan(items, new Set(open.flatMap(check => check.productIds)), asOf, fresh.timeZone);
}
/** One light row per counted ingredient. */
export async function outlookList(c: InventoryContext, search: URLSearchParams) {
  const status = search.get("status") ?? "", sort = search.get("sort") ?? "urgent", categoryId = search.get("categoryId");
  if (status && !outlookFilters.includes(status as OutlookFilter)) throw new InventoryError(422, "Choose a valid stock outlook filter.");
  if (!outlookSorts.includes(sort as OutlookSort)) throw new InventoryError(422, "Choose a valid sort order.");
  const filter = { q: (search.get("q") ?? "").slice(0, 150), categoryId: categoryId ? uuid(categoryId, "category") : "", status: status as OutlookFilter | "", sort: sort as OutlookSort, page: pageNumber(search) };
  return stockTransaction(c, c.locationId, async (tx, fresh) => {
    const s = scope(fresh), asOf = new Date();
    const [{ latest }, uncounted] = await Promise.all([
      forecasts(tx, fresh, asOf),
      tx.product.count({ where: { organisationId: fresh.organisationId, batches: { some: s }, observations: { none: s } } }),
    ]);
    const rows = latest.map(({ check, outlook }) => outlookRow({ productId: check.productId, unit: check.unit, name: check.product.name, categoryId: check.product.categoryId, checkedAt: check.endAt }, outlook, asOf));
    return { ...selectOutlook(rows, filter), uncounted, asOf: asOf.toISOString() };
  }, "read");
}
const likelyLosses = (outlook: ReturnType<typeof stockOutlook>) => outlook.state === "ready" ? outlook.losses.filter(loss => loss.likely) : [];
/** Every ingredient that may have food left over. Only those read the longer history the safe amount needs. */
export async function surplusList(c: InventoryContext): Promise<SurplusView> {
  return stockTransaction(c, c.locationId, async (tx, fresh) => {
    const s = scope(fresh), asOf = new Date();
    const [{ current, latest }, uncounted] = await Promise.all([
      forecasts(tx, fresh, asOf),
      tx.product.count({ where: { organisationId: fresh.organisationId, batches: { some: s }, observations: { none: s } } }),
    ]);
    const atRisk = latest.filter(({ outlook }) => likelyLosses(outlook).length);
    const codes = [...new Set(atRisk.flatMap(({ outlook }) => likelyLosses(outlook).map(loss => loss.code)))];
    const [checks, batches, sealed] = atRisk.length ? await Promise.all([
      tx.consumptionObservation.findMany({
        where: { ...s, productId: { in: [...new Set(atRisk.map(({ check }) => check.productId))] }, OR: [{ id: { in: atRisk.map(({ check }) => check.id) } }, { startAt: { gte: new Date(asOf.getTime() - SURPLUS_HISTORY_DAYS * 86_400_000) } }] },
        select: { productId: true, unit: true, startAt: true, endAt: true, closingQuantity: true, totalConsumptionQuantity: true, dataQuality: true, qualityFlags: true, stockout: true },
      }),
      tx.inventoryBatch.findMany({
        where: { ...s, internalCode: { in: codes } },
        select: { id: true, internalCode: true, trackingMode: true, bulkAvailableQuantity: true, printedDeadlineAt: true, totalPurchaseCost: true, receivedQuantity: true, currency: true, expiryAction: { select: { kind: true, status: true, quantity: true, revision: true } } },
      }),
      tx.inventoryContainer.groupBy({ by: ["batchId"], where: { ...s, batch: { internalCode: { in: codes } }, state: "SEALED", disposition: "ACCEPTED", remainingQuantity: { gt: 0 } }, _sum: { remainingQuantity: true } }),
    ]) : [[], [], []];
    const allergens = await batchAllergens(tx, s, batches.map(batch => batch.id));
    const histories = Map.groupBy(checks, check => `${check.productId}/${check.unit}`), records = new Map(batches.map(batch => [batch.internalCode, batch]));
    const unopened = new Map(sealed.map(row => [row.batchId, row._sum.remainingQuantity]));
    const facts = (code: string, at: string): BatchFacts | undefined => {
      const batch = records.get(code);
      if (!batch) return undefined;
      const { expiryAction: plan, totalPurchaseCost: cost } = batch;
      return {
        id: batch.id, allergens: allergens.get(batch.id)?.status ?? "UNCHECKED", plan: plan && { ...plan, quantity: plan.quantity.toFixed() },
        unitCost: cost !== null && batch.currency === fresh.currency && batch.receivedQuantity.gt(0) ? cost.div(batch.receivedQuantity).toFixed() : null,
        // Plans accept only unopened stock. Opened stock has its own, earlier deadline.
        eligible: batch.printedDeadlineAt?.getTime() !== Date.parse(at) ? "0" : batch.trackingMode === "BULK" ? batch.bulkAvailableQuantity.toFixed() : unopened.get(batch.id)?.toFixed() ?? "0",
      };
    };
    const items = atRisk.flatMap(({ check, outlook }) => surplusItem(
      { productId: check.productId, unit: check.unit, name: check.product.name, categoryId: check.product.categoryId, checkedAt: check.endAt }, outlook,
      surplusAdvice(histories.get(`${check.productId}/${check.unit}`)!, current(check.productId, check.unit), asOf, outlook, BUSY_FACTORS), facts) ?? []);
    const checked = latest.filter(({ outlook }) => forecastable(outlook)).length, empty = latest.filter(({ outlook }) => outlook.state === "unavailable" && outlook.reason === "out_of_stock").length;
    return { items, asOf: asOf.toISOString(), currency: fresh.currency, checked, waiting: latest.length - checked - empty + uncounted };
  }, "read");
}
/** For the dashboard: batches likely to pass their use-by unused, and today's counts, from one forecast. */
export async function kitchenToday(c: InventoryContext, asOf: Date) {
  return stockTransaction(c, c.locationId, async (tx, fresh) => {
    const forecast = await forecasts(tx, fresh, asOf), { latest } = forecast, { due, urgent } = await countsFrom(tx, fresh, forecast, asOf);
    return {
      surplus: { checked: latest.filter(({ outlook }) => forecastable(outlook)).length, batches: new Set(latest.flatMap(({ outlook }) => likelyLosses(outlook).map(loss => loss.code))).size },
      counts: { due, urgent },
    };
  }, "read");
}
export async function savePolicy(c: InventoryContext, value: unknown) {
  const v=object(value);only(v,["expectedLocationId","productId","frequencyHours"]);
  const automatic=v.frequencyHours===null;
  if(!automatic&&(!Number.isSafeInteger(v.frequencyHours)||Number(v.frequencyHours)<1||Number(v.frequencyHours)>8760))throw new InventoryError(422,"Stock check frequency must be 1–8,760 hours.");
  const productId=uuid(v.productId,"ingredient");
  return stockTransaction(c,uuid(v.expectedLocationId,"restaurant"),async(tx,fresh)=>{
    const s=scope(fresh);
    if(!await tx.inventoryBatch.findFirst({where:{...s,productId}}))throw new InventoryError(404,"Ingredient not found at this restaurant.");
    if(automatic){await tx.ingredientCheckPolicy.deleteMany({where:{...s,productId}});return {productId,frequencyHours:null};}
    return tx.ingredientCheckPolicy.upsert({where:{organisationId_restaurantLocationId_productId:{...s,productId}},create:{...s,productId,frequencyHours:Number(v.frequencyHours),updatedBy:fresh.userId},update:{frequencyHours:Number(v.frequencyHours),updatedBy:fresh.userId}});
  },"manage");
}
