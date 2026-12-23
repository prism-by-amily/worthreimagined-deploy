import "server-only";
import { getDb } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { locationContext, type InventoryContext } from "@/lib/inventory/context";
import { InventoryError } from "@/lib/inventory/errors";
import type { DateReminders } from "@/lib/notifications/notifications";
import { batchActionPlans } from "./plan-summaries";
import { batchAllergens, unknownAllergens } from "@/lib/allergens/batches";
import { Decimal } from "@/lib/inventory/quantities";
import { EXPIRY_PAGE_SIZE, expiryDates, expiryViews, expiryViewWhere, type ExpiryCounts, type ExpiryListing, type ExpirySearch } from "./presentation";

/** Past use-by and held stock remain visible. An expiry queue is not a list of
 * usable stock; rejected, empty and completed stock is excluded. */
export function retainedStock(scope: { organisationId: string; restaurantLocationId: string }) {
  const activeContainers = {
    ...scope, disposition: { in: ["ACCEPTED", "QUARANTINED"] },
    state: { notIn: ["CONSUMED", "DISCARDED"] }, remainingQuantity: { gt: 0 },
  } satisfies Prisma.InventoryContainerWhereInput;
  const retained: Prisma.InventoryBatchWhereInput = { OR: [
    { trackingMode: "BULK", OR: [{ bulkAvailableQuantity: { gt: 0 } }, { bulkQuarantinedQuantity: { gt: 0 } }] },
    { trackingMode: "PACKAGED", containers: { some: activeContainers } },
  ] };
  return { activeContainers, retained };
}

/** The dashboard's and the bell's reminders, counted exactly as the filters on Expiry Management count them. */
export async function expiryAttention(context: InventoryContext): Promise<DateReminders> {
  return getDb().$transaction(async (tx) => {
    const fresh = await locationContext(context.userId, context.locationId, tx);
    if (fresh.organisationId !== context.organisationId) throw new InventoryError(409, "The restaurant context changed. Select your restaurant again.");
    const scope = { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId };
    const dates = expiryDates(new Date().toISOString(), fresh.timeZone), { retained } = retainedStock(scope);
    const count = (where: Prisma.InventoryBatchWhereInput) => tx.inventoryBatch.count({ where: { ...scope, AND: [retained, where] } });
    const useBy = (printedExpiryDate: Date) => count({ dateType: "USE_BY", printedExpiryDate });
    const [pastUseBy, pastBestBefore, undated, useByToday, useByTomorrow] = await Promise.all([
      ...(["expired", "review", "unknown"] as const).map((view) => count(expiryViewWhere(view, dates))), useBy(dates.today), useBy(dates.tomorrow),
    ]);
    return { pastUseBy, pastBestBefore, undated, useByToday, useByTomorrow };
  }, { isolationLevel: "RepeatableRead" });
}

export async function listExpiries(context: InventoryContext, search: ExpirySearch): Promise<ExpiryListing> {
  const listing = await getDb().$transaction(async (tx) => {
    const fresh = await locationContext(context.userId, context.locationId, tx);
    if (fresh.organisationId !== context.organisationId) throw new InventoryError(409, "The restaurant context changed. Select your restaurant again.");
    const asOf = new Date().toISOString();
    const dates = expiryDates(asOf, fresh.timeZone);
    const scope = { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId };
    const { activeContainers, retained } = retainedStock(scope);
    const query: Prisma.InventoryBatchWhereInput = search.q ? { OR: [
      { product: { name: { contains: search.q, mode: "insensitive" } } },
      { product: { brand: { contains: search.q, mode: "insensitive" } } },
      { internalCode: { contains: search.q, mode: "insensitive" } },
      { manufacturerBatchNumber: { contains: search.q, mode: "insensitive" } },
      { receipt: { supplier: { name: { contains: search.q, mode: "insensitive" } } } },
    ] } : {};
    const type: Prisma.InventoryBatchWhereInput = search.dateType === "all" ? {} : { dateType: search.dateType === "use-by" ? "USE_BY" : "BEST_BEFORE" };
    const where = (view: ExpirySearch["view"]): Prisma.InventoryBatchWhereInput => ({
      ...scope, AND: [retained, query, type, expiryViewWhere(view, dates)],
    });
    // Counts cover the whole matching restaurant inventory, not just this page.
    const values = await Promise.all(expiryViews.map(({ value }) => tx.inventoryBatch.count({ where: where(value) })));
    const counts = Object.fromEntries(expiryViews.map(({ value }, index) => [value, values[index]])) as ExpiryCounts;
    const total = counts[search.view];
    const pages = Math.max(1, Math.ceil(total / EXPIRY_PAGE_SIZE));
    const page = Math.min(search.page, pages);
    const batches = await tx.inventoryBatch.findMany({
      where: where(search.view), take: EXPIRY_PAGE_SIZE, skip: (page - 1) * EXPIRY_PAGE_SIZE,
      orderBy: [{ printedExpiryDate: { sort: "asc", nulls: "first" } }, { id: "asc" }],
      select: {
        id: true, productId: true, internalCode: true, manufacturerBatchNumber: true, trackingMode: true, unit: true, quantityQuality: true,
        dateType: true, printedExpiryDate: true, printedDeadlineAt: true, missingDateReason: true,
        bulkAvailableQuantity: true, bulkQuarantinedQuantity: true,
        product: { select: { name: true, brand: true } }, receipt: { select: { supplier: { select: { name: true } } } },
        storage: { select: { name: true } }, quarantineStorage: { select: { name: true } },
        containers: { where: { ...activeContainers, state: "OPENED" }, take: 1, select: { id: true } },
      },
    });
    // Aggregate only the visible page's containers in Postgres. Include their
    // actual storage locations instead of assuming they remain at receipt storage.
    const groups = batches.length ? await tx.inventoryContainer.groupBy({
      by: ["batchId", "disposition", "storageLocationId", "state"],
      where: { ...activeContainers, batchId: { in: batches.map((batch) => batch.id) } },
      _sum: { remainingQuantity: true }, _count: { _all: true },
    }) : [];
    const storageIds = [...new Set(groups.flatMap((group) => group.storageLocationId ? [group.storageLocationId] : []))];
    const locations = storageIds.length ? await tx.storageLocation.findMany({ where: { ...scope, id: { in: storageIds } }, select: { id: true, name: true } }) : [];
    const storageNames = new Map(locations.map((storage) => [storage.id, storage.name]));
    const allergens = await batchAllergens(tx, scope, batches.map((batch) => batch.id));
    const items = batches.map((batch) => {
      const holdings = groups.filter((group) => group.batchId === batch.id);
      const held = batch.trackingMode === "BULK" ? batch.bulkQuarantinedQuantity : holdings.filter((group) => group.disposition === "QUARANTINED").reduce((sum, group) => sum.plus(group._sum.remainingQuantity ?? 0), new Decimal(0));
      const remaining = batch.trackingMode === "BULK" ? batch.bulkAvailableQuantity.plus(batch.bulkQuarantinedQuantity) : holdings.reduce((sum, group) => sum.plus(group._sum.remainingQuantity ?? 0), new Decimal(0));
      const storage = batch.trackingMode === "BULK" ? [
        ...(batch.bulkAvailableQuantity.gt(0) ? [batch.storage?.name ?? "Not assigned"] : []),
        ...(batch.bulkQuarantinedQuantity.gt(0) ? [batch.quarantineStorage?.name ?? "Not assigned"] : []),
      ] : holdings.map((group) => group.storageLocationId ? storageNames.get(group.storageLocationId) ?? "Not assigned" : "Not assigned");
      return {
        id: batch.id, productId: batch.productId, allergens: allergens.get(batch.id) ?? unknownAllergens, code: batch.internalCode, manufacturerBatchNumber: batch.manufacturerBatchNumber,
        name: batch.product.name, brand: batch.product.brand, supplier: batch.receipt.supplier.name,
        dateType: batch.dateType, printedExpiryDate: batch.printedExpiryDate?.toISOString() ?? null, missingDateReason: batch.missingDateReason,
        remaining: remaining.toFixed(), held: held.toFixed(), unit: batch.unit, estimated: batch.quantityQuality === "ESTIMATED",
        containers: batch.trackingMode === "BULK" ? null : holdings.reduce((sum, group) => sum + group._count._all, 0),
        storage: [...new Set(storage)].sort((a, b) => a.localeCompare(b)), hasOpenedContainers: batch.containers.length > 0,
        eligible: batch.trackingMode === "BULK" ? batch.bulkAvailableQuantity.toFixed() : holdings.filter((group) => group.disposition === "ACCEPTED" && group.state === "SEALED").reduce((sum, group) => sum.plus(group._sum.remainingQuantity ?? 0), new Decimal(0)).toFixed(),
        printedDeadlineAt: batch.printedDeadlineAt?.toISOString() ?? null, action: null,
      };
    });
    const location = await tx.restaurantLocation.findUniqueOrThrow({ where: { id: fresh.locationId }, select: { name: true } });
    return { items, counts, search: { ...search, page }, total, pages, locationName: location.name, locationId: fresh.locationId, canManage: fresh.canManage, timeZone: fresh.timeZone, asOf, refreshAt: dates.refreshAt, actionsAvailable: true };
  }, { isolationLevel: "RepeatableRead" });
  const { plans, available } = await batchActionPlans(context, listing.items.map((item) => item.id));
  return { ...listing, actionsAvailable: available, items: listing.items.map((item) => ({ ...item, action: plans.get(item.id) ?? null })) };
}
