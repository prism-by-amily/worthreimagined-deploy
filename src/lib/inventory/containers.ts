import "server-only";
import { getDb } from "@/lib/db";
import { locationContext, requireInventoryUser, type InventoryContext } from "./context";
import { InventoryError } from "./errors";
import { recordedProduct } from "./listing";
import { uuid } from "./validation";
import { batchActionPlans } from "@/lib/expiry/plan-summaries";
import { canUse, locationAccess } from "@/lib/accounts/permissions";
import { productAllergensHref } from "@/lib/allergens/allergens";
import { batchAllergens, unknownAllergens } from "@/lib/allergens/batches";

// QR access is based on the container's actual location, never the selected
// location cookie. Filter membership and assignment before returning any data.
export async function getContainer(id: string) {
  const user = await requireInventoryUser();
  uuid(id, "container");
  const container = await getDb().inventoryContainer.findFirst({
    where: { id, batch: { receipt: { location: {
      archivedAt: null,
      organisation: { memberships: { some: { userId: user.id } } },
      OR: [
        { organisation: { memberships: { some: { userId: user.id, role: { in: ["OWNER", "ADMIN"] } } } } },
        { assignments: { some: { userId: user.id } } },
      ],
    } } } },
    select: {
      id: true, serial: true, state: true, disposition: true, remainingQuantity: true, unit: true,
      storage: { select: { name: true } },
      batch: { select: {
        id: true, productId: true, organisationId: true, restaurantLocationId: true, internalCode: true, manufacturerBatchNumber: true, productSnapshot: true,
        dateType: true, printedExpiryDate: true,
        receipt: { select: { location: { select: {
          name: true, timeZone: true,
          organisation: { select: { name: true, memberships: { where: { userId: user.id }, select: { role: true } } } },
          assignments: { where: { userId: user.id }, select: { role: true } },
        } } } },
      } },
    },
  });
  const location = container?.batch.receipt.location;
  const access = location ? locationAccess(location.organisation.memberships[0]?.role, location.assignments[0]?.role) : null;
  if (!container || !access) throw new InventoryError(404, "Container not found.");
  // Staff see what keeps food safe (dates, state, storage) but not amounts, so counts stay blind.
  const manager = canUse(access, "inventory");
  const action = manager ? (await batchActionPlans({ organisationId: container.batch.organisationId, locationId: container.batch.restaurantLocationId }, [container.batch.id])).plans.get(container.batch.id) ?? null : null;
  // Everyone who can scan the label sees these: allergens keep people safe.
  const allergens = (await batchAllergens(getDb(), { organisationId: container.batch.organisationId, restaurantLocationId: container.batch.restaurantLocationId }, [container.batch.id])).get(container.batch.id) ?? unknownAllergens;
  return {
    action, allergens, checkAllergensAt: manager ? productAllergensHref(container.batch.productId) : null, timeZone: container.batch.receipt.location.timeZone,
    id: container.id, serial: container.serial, state: container.state, disposition: container.disposition,
    remainingQuantity: manager ? container.remainingQuantity.toString() : null, unit: container.unit, storage: container.storage?.name ?? null,
    batchId: container.batch.id, batchCode: container.batch.internalCode,
    manufacturerBatchNumber: container.batch.manufacturerBatchNumber,
    productName: recordedProduct(container.batch.productSnapshot).name ?? "Product name not recorded",
    dateType: container.batch.dateType, printedExpiryDate: container.batch.printedExpiryDate?.toISOString() ?? null,
    locationName: container.batch.receipt.location.name, organisationName: container.batch.receipt.location.organisation.name,
  };
}

export async function getBatchLabels(context: InventoryContext, id: string) {
  const batch = await getDb().$transaction(async (tx) => {
    const fresh = await locationContext(context.userId, context.locationId, tx);
    if (fresh.organisationId !== context.organisationId) throw new InventoryError(409, "The organisation context changed.");
    const batch = await tx.inventoryBatch.findFirst({
      where: { id, organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId },
      select: {
        internalCode: true, manufacturerBatchNumber: true, productSnapshot: true, trackingMode: true, unit: true,
        dateType: true, printedExpiryDate: true,
        receipt: { select: { location: { select: { name: true, timeZone: true } } } },
        // All existing containers, including quarantined ones; no creation,
        // renumbering or first-page limit. Reprints retain the same identities.
        containers: { orderBy: { serial: "asc" }, select: { id: true, serial: true, disposition: true, state: true } },
      },
    });
    if (!batch) throw new InventoryError(404, "Inventory batch not found.");
    return {
      ...batch, productName: recordedProduct(batch.productSnapshot).name ?? "Product name not recorded",
      productSnapshot: undefined, printedExpiryDate: batch.printedExpiryDate?.toISOString() ?? null,
      locationName: batch.receipt.location.name, timeZone: batch.receipt.location.timeZone,
    };
  }, { isolationLevel: "RepeatableRead" });
  const { plans } = await batchActionPlans(context, [id]);
  return { ...batch, action: plans.get(id) ?? null };
}
