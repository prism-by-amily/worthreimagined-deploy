import "server-only";
import { getDb } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { buildHorizon } from "@/lib/dashboard/horizon";
import type { DashboardSummary, MetricQuality } from "@/lib/dashboard/types";
import { locationContext, type InventoryContext } from "./context";
import { Decimal } from "./quantities";
import { InventoryError } from "./errors";
import { expiryWindowEnd } from "./expiry";
import { batchActionPlans } from "@/lib/expiry/plan-summaries";

type SummaryRow = {
  id: string; code: string; productId: string; productName: string; quantityQuality: "VERIFIED" | "ESTIMATED";
  dateType: "USE_BY" | "BEST_BEFORE" | "NOT_APPLICABLE" | "UNKNOWN";
  printedDeadlineAt: Date | null; deadlineAt: Date | null; openingDeadlineAt: Date | null;
  remainingQuantity: Prisma.Decimal; usableQuantity: Prisma.Decimal;
  receivedQuantity: Prisma.Decimal; quarantinedQuantity: Prisma.Decimal; rejectedQuantity: Prisma.Decimal;
  totalPurchaseCost: Prisma.Decimal | null; currency: string; verificationFlags: Prisma.JsonValue;
};

// One grouped row per batch, never one row per stock unit. The query performs
// container filtering/aggregation in Postgres and keeps all amounts as decimals.
export async function inventoryOverview(context: InventoryContext) {
  const at = new Date();
  const asOf = at.toISOString();
  const rows = await getDb().$transaction(async (tx) => {
    const fresh = await locationContext(context.userId, context.locationId, tx);
    if (fresh.organisationId !== context.organisationId) throw new InventoryError(409, "The organisation context changed.");
    return tx.$queryRaw<SummaryRow[]>`
      SELECT b.id, b.internal_code AS code, b.product_id AS "productId", p.name AS "productName", b.quantity_quality AS "quantityQuality",
             b.date_type AS "dateType", b.printed_deadline_at AS "printedDeadlineAt",
             CASE WHEN b.tracking_mode = 'BULK' THEN b.printed_deadline_at ELSE c.deadline END AS "deadlineAt",
             c.opening_deadline AS "openingDeadlineAt",
             CASE WHEN b.tracking_mode = 'BULK' THEN b.bulk_available_quantity ELSE COALESCE(c.remaining, 0) END AS "remainingQuantity",
             CASE WHEN b.date_type = 'UNKNOWN'
                    OR (b.date_type IN ('USE_BY', 'BEST_BEFORE') AND b.printed_deadline_at IS NULL)
                    OR (b.date_type = 'USE_BY' AND b.printed_deadline_at <= ${at}) THEN 0
                  WHEN b.tracking_mode = 'BULK' THEN b.bulk_available_quantity
                  ELSE COALESCE(c.usable, 0) END AS "usableQuantity",
             b.received_quantity AS "receivedQuantity", b.quarantined_quantity AS "quarantinedQuantity",
             b.rejected_quantity AS "rejectedQuantity", b.total_purchase_cost AS "totalPurchaseCost",
             b.currency, b.verification_flags AS "verificationFlags"
      FROM inventory_batches b
      JOIN products p ON p.id = b.product_id AND p.organisation_id = b.organisation_id
      LEFT JOIN LATERAL (
        SELECT SUM(i.remaining_quantity) AS remaining,
               SUM(i.remaining_quantity) FILTER (WHERE i.after_opening_deadline_at IS NULL OR i.after_opening_deadline_at > ${at}) AS usable,
               MIN(i.after_opening_deadline_at) FILTER (WHERE i.after_opening_deadline_at > ${at}) AS opening_deadline,
               MIN(LEAST(i.effective_deadline_at, i.after_opening_deadline_at, b.printed_deadline_at))
                 FILTER (WHERE i.after_opening_deadline_at IS NULL OR i.after_opening_deadline_at > ${at}) AS deadline
        FROM inventory_containers i
        WHERE i.batch_id = b.id AND i.organisation_id = b.organisation_id
          AND i.restaurant_location_id = b.restaurant_location_id
          AND i.disposition = 'ACCEPTED' AND i.state NOT IN ('CONSUMED', 'DISCARDED')
          AND (i.state <> 'OPENED' OR i.after_opening_deadline_at IS NOT NULL)
          AND i.remaining_quantity > 0
      ) c ON true
      WHERE b.organisation_id = ${context.organisationId}::uuid
        AND b.restaurant_location_id = ${context.locationId}::uuid
    `;
  }, { isolationLevel: "RepeatableRead" });

  const usable = rows.filter((row) => new Decimal(row.usableQuantity).gt(0));
  const quality: MetricQuality = usable.some((row) => row.quantityQuality === "ESTIMATED") ? usable.some((row) => row.quantityQuality === "VERIFIED") ? "mixed" : "estimated" : "verified";
  const windowEnd = expiryWindowEnd(asOf, context.timeZone);
  const upcoming = usable.filter((row) => row.deadlineAt && row.deadlineAt.getTime() > at.getTime() && row.deadlineAt.getTime() <= windowEnd.getTime());
  const urgent = upcoming.filter((row) => row.deadlineAt!.getTime() <= at.getTime() + 86400000);
  const byOpening = (row: SummaryRow) => row.openingDeadlineAt !== null && row.deadlineAt?.getTime() === row.openingDeadlineAt.getTime();
  // An after-opening limit is a hard stop like a use-by, whatever the printed date means.
  const horizon = buildHorizon(usable.filter((row) => row.deadlineAt && row.deadlineAt > at).map((row) => ({
    code: row.code, name: row.productName, opened: byOpening(row), at: row.deadlineAt!, kind: row.dateType === "BEST_BEFORE" && !byOpening(row) ? "best_before" : "use_by",
  })), asOf, context.timeZone);
  let knownValue = new Decimal(0);
  let unknownCostBatchCount = 0;
  for (const row of usable) {
    if (row.totalPurchaseCost === null || row.currency !== context.currency) unknownCostBatchCount++;
    else knownValue = knownValue.plus(new Decimal(row.totalPurchaseCost).mul(row.usableQuantity).div(row.receivedQuantity));
  }
  const source = { kind: "inventory" as const, asOf };
  const count = (value: number) => ({ state: value === 0 ? "empty" as const : "ready" as const, value, quality, source });
  const expiryCount = (items: SummaryRow[]) => ({ ...count(items.length), source: { ...source, dateTypeCounts: {
    useBy: items.filter((row) => row.dateType === "USE_BY").length,
    bestBefore: items.filter((row) => row.dateType === "BEST_BEFORE").length,
    opened: items.filter(byOpening).length,
  } } });
  const summary: DashboardSummary = {
    scope: { state: "verified", organisationId: context.organisationId, locationId: context.locationId, timeZone: context.timeZone }, asOf,
    totalStockBatches: { state: usable.length ? "ready" : "empty", value: { batches: usable.length, uniqueProducts: new Set(usable.map((row) => row.productId)).size }, quality, source },
    expiringSoon: expiryCount(upcoming), urgentExpiries: expiryCount(urgent),
    inventoryValue: { state: usable.length ? "ready" : "empty", value: { knownValue: { minorUnits: knownValue.mul(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0), currency: context.currency }, unknownCostBatchCount, complete: unknownCostBatchCount === 0 }, quality, source },
    stockAtRisk: { state: "unavailable", reason: "risk_not_available" }, predictedSurplus: { state: "unavailable", reason: "forecast_not_available" },
  };
  return {
    summary,
    horizon,
    exceptions: {
      quarantinedBatches: rows.filter((row) => new Decimal(row.quarantinedQuantity).gt(0)).length,
      rejectedBatches: rows.filter((row) => new Decimal(row.rejectedQuantity).gt(0)).length,
      expiredUseByBatches: rows.filter((row) => row.dateType === "USE_BY" && row.printedDeadlineAt && row.printedDeadlineAt <= at && new Decimal(row.remainingQuantity).gt(0)).length,
      overdueBestBeforeBatches: rows.filter((row) => row.dateType === "BEST_BEFORE" && row.printedDeadlineAt && row.printedDeadlineAt <= at && new Decimal(row.remainingQuantity).gt(0)).length,
      unknownDateBatches: rows.filter((row) => row.dateType === "UNKNOWN" || (row.dateType !== "NOT_APPLICABLE" && !row.printedDeadlineAt)).length,
      verificationRequiredBatches: rows.filter((row) => Array.isArray(row.verificationFlags) && row.verificationFlags.length > 0).length,
      expiringUseByBatches: upcoming.filter((row) => row.dateType === "USE_BY").length,
      expiringBestBeforeBatches: upcoming.filter((row) => row.dateType === "BEST_BEFORE").length,
    },
  };
}

export async function getBatch(context: InventoryContext, id: string, request: Request) {
  const cursor = new URL(request.url).searchParams.get("cursor");
  const batch = await getDb().inventoryBatch.findFirst({ where: { id, organisationId: context.organisationId, restaurantLocationId: context.locationId }, include: { receipt: { select: { id: true, receivedAt: true, recordedAt: true, recordedBy: true, supplier: { select: { id: true, name: true } }, invoiceReference: true, notes: true } } } });
  if (!batch) throw new InventoryError(404, "Inventory batch not found.");
  const cursorFilter = cursor && /^[\da-f-]{36}$/i.test(cursor) ? { id: { gt: cursor } } : {};
  const [containers, movements] = await Promise.all([
    getDb().inventoryContainer.findMany({ where: { batchId: batch.id, organisationId: context.organisationId, restaurantLocationId: context.locationId, ...cursorFilter }, orderBy: { id: "asc" }, take: 101 }),
    getDb().stockMovement.findMany({ where: { batchId: batch.id, organisationId: context.organisationId, restaurantLocationId: context.locationId }, orderBy: [{ occurredAt: "desc" }, { id: "desc" }], take: 100 }),
  ]);
  const { plans } = await batchActionPlans(context, [batch.id]);
  return { batch: { ...batch, action: plans.get(batch.id) ?? null }, containers: { items: containers.slice(0, 100), nextCursor: containers.length > 100 ? containers[99].id : null }, movements: { items: movements, limited: movements.length === 100 } };
}
