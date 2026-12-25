import "server-only";
import { getDb } from "@/lib/db";
import { batchActionPlans } from "@/lib/expiry/plan-summaries";
import type { Prisma } from "@/generated/prisma/client";
import { locationContext, type InventoryContext } from "./context";
import { InventoryError } from "./errors";
import { batchAllergens, unknownAllergens } from "@/lib/allergens/batches";
import { INVENTORY_PAGE_SIZE, recordedProduct, type InventoryItem, type InventoryListing, type InventorySearch } from "./listing";

export async function listInventory(context: InventoryContext, search: InventorySearch): Promise<InventoryListing> {
  const listing = await getDb().$transaction(async (tx) => {
    const fresh = await locationContext(context.userId, context.locationId, tx);
    if (fresh.organisationId !== context.organisationId) throw new InventoryError(409, "The restaurant context changed. Select your restaurant again.");
    const where: Prisma.InventoryBatchWhereInput = { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId };
    if (search.q) where.AND = [{ OR: [
      { product: { name: { contains: search.q, mode: "insensitive" } } },
      { product: { brand: { contains: search.q, mode: "insensitive" } } },
      { product: { barcode: { contains: search.q, mode: "insensitive" } } },
      { internalCode: { contains: search.q, mode: "insensitive" } },
      { manufacturerBatchNumber: { contains: search.q, mode: "insensitive" } },
      { receipt: { supplier: { name: { contains: search.q, mode: "insensitive" } } } },
      { receipt: { invoiceReference: { contains: search.q, mode: "insensitive" } } },
    ] }];
    if (search.filter === "rejected") where.rejectedQuantity = { gt: 0 };
    else if (search.filter === "accepted" || search.filter === "quarantined") {
      const accepted = search.filter === "accepted";
      where.OR = [
        { trackingMode: "BULK", ...(accepted ? { bulkAvailableQuantity: { gt: 0 } } : { bulkQuarantinedQuantity: { gt: 0 } }) },
        { trackingMode: "PACKAGED", containers: { some: {
          organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId,
          disposition: accepted ? "ACCEPTED" : "QUARANTINED", state: { notIn: ["CONSUMED", "DISCARDED"] }, remainingQuantity: { gt: 0 },
        } } },
      ];
    }
    const total = await tx.inventoryBatch.count({ where });
    const pages = Math.max(1, Math.ceil(total / INVENTORY_PAGE_SIZE));
    const page = Math.min(search.page, pages);
    const batches = await tx.inventoryBatch.findMany({
      where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: INVENTORY_PAGE_SIZE, skip: (page - 1) * INVENTORY_PAGE_SIZE,
      select: {
        id: true, productId: true, internalCode: true, manufacturerBatchNumber: true, missingBatchReason: true,
        trackingMode: true, unit: true, quantityQuality: true, quantityPerContainer: true,
        receivedQuantity: true, acceptedQuantity: true, quarantinedQuantity: true, rejectedQuantity: true,
        bulkAvailableQuantity: true, bulkQuarantinedQuantity: true,
        receivedContainerCount: true, acceptedContainerCount: true, quarantinedContainerCount: true, rejectedContainerCount: true,
        dateType: true, printedExpiryDate: true, printedDeadlineAt: true, missingDateReason: true,
        packagingCondition: true, deliveryTemperature: true, dispositionReason: true, qualityReviewNote: true,
        verificationFlags: true, productSnapshot: true, purchasePrice: true, totalPurchaseCost: true, currency: true, costBasis: true,
        product: { select: { name: true, brand: true, category: { select: { name: true } } } },
        storage: { select: { name: true } }, quarantineStorage: { select: { name: true } },
        receipt: { select: { id: true, receivedAt: true, invoiceReference: true, notes: true, supplier: { select: { name: true } } } },
      },
    });
    // Aggregate in Postgres for this page only; never fetch every container.
    const groups = batches.length ? await tx.inventoryContainer.groupBy({
      by: ["batchId", "disposition"],
      where: { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId, batchId: { in: batches.map((batch) => batch.id) }, state: { notIn: ["CONSUMED", "DISCARDED"] }, remainingQuantity: { gt: 0 } },
      _sum: { remainingQuantity: true }, _count: { _all: true },
    }) : [];
    const allergens = await batchAllergens(tx, { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId }, batches.map((batch) => batch.id));
    const items: InventoryItem[] = batches.map((batch) => {
      const accepted = groups.find((group) => group.batchId === batch.id && group.disposition === "ACCEPTED");
      const quarantined = groups.find((group) => group.batchId === batch.id && group.disposition === "QUARANTINED");
      return {
        action: null, allergens: allergens.get(batch.id) ?? unknownAllergens,
        id: batch.id, productId: batch.productId, code: batch.internalCode, name: batch.product.name, brand: batch.product.brand, category: batch.product.category?.name ?? null,
        manufacturerBatchNumber: batch.manufacturerBatchNumber, missingBatchReason: batch.missingBatchReason,
        trackingMode: batch.trackingMode, unit: batch.unit, quantityQuality: batch.quantityQuality,
        quantityPerContainer: batch.quantityPerContainer?.toFixed() ?? null, receivedQuantity: batch.receivedQuantity.toFixed(),
        acceptedQuantity: batch.acceptedQuantity.toFixed(), rejectedQuantity: batch.rejectedQuantity.toFixed(), quarantinedQuantity: batch.quarantinedQuantity.toFixed(),
        acceptedRemaining: batch.trackingMode === "BULK" ? batch.bulkAvailableQuantity.toFixed() : accepted?._sum.remainingQuantity?.toFixed() ?? "0",
        quarantinedRemaining: batch.trackingMode === "BULK" ? batch.bulkQuarantinedQuantity.toFixed() : quarantined?._sum.remainingQuantity?.toFixed() ?? "0",
        receivedContainerCount: batch.receivedContainerCount, acceptedContainerCount: batch.acceptedContainerCount, rejectedContainerCount: batch.rejectedContainerCount, quarantinedContainerCount: batch.quarantinedContainerCount,
        remainingContainerCount: (accepted?._count._all ?? 0) + (quarantined?._count._all ?? 0),
        storage: batch.storage?.name ?? null, quarantineStorage: batch.quarantineStorage?.name ?? null,
        dateType: batch.dateType, printedExpiryDate: batch.printedExpiryDate?.toISOString() ?? null, printedDeadlineAt: batch.printedDeadlineAt?.toISOString() ?? null, missingDateReason: batch.missingDateReason,
        packagingCondition: batch.packagingCondition, deliveryTemperature: batch.deliveryTemperature?.toFixed() ?? null,
        dispositionReason: batch.dispositionReason, qualityReviewNote: batch.qualityReviewNote,
        // Allergens are shown from their live check; the flag only says what was known on delivery day.
        verificationFlags: Array.isArray(batch.verificationFlags) ? batch.verificationFlags.filter((flag): flag is string => typeof flag === "string" && flag !== "ALLERGENS_UNVERIFIED") : [],
        product: recordedProduct(batch.productSnapshot), purchasePrice: batch.purchasePrice?.toFixed() ?? null,
        totalPurchaseCost: batch.totalPurchaseCost?.toFixed() ?? null, currency: batch.currency, costBasis: batch.costBasis,
        receiptId: batch.receipt.id, supplier: batch.receipt.supplier.name, invoiceReference: batch.receipt.invoiceReference, receivedAt: batch.receipt.receivedAt.toISOString(), notes: batch.receipt.notes,
      };
    });
    return { items, search: { ...search, page }, total, pages, timeZone: fresh.timeZone, asOf: new Date().toISOString() };
  }, { isolationLevel: "RepeatableRead" });
  const { plans } = await batchActionPlans(context, listing.items.map((item) => item.id));
  return { ...listing, items: listing.items.map((item) => ({ ...item, action: plans.get(item.id) ?? null })) };
}
