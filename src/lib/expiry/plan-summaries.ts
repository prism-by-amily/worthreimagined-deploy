import "server-only";
import { getDb } from "@/lib/db";
import type { InventoryContext } from "@/lib/inventory/context";
import { missingInventorySchema } from "@/lib/inventory/errors";
import { actionView, planSelect } from "./action-plans";
import type { ActionView } from "./actions";

// Read plans once per page, scoped to the batches actually being displayed.
// Completed and cancelled plans remain visible as the batch's latest decision.
export async function batchActionPlans(context: Pick<InventoryContext, "organisationId" | "locationId">, batchIds: readonly string[]) {
  const plans = new Map<string, ActionView>();
  if (!batchIds.length) return { plans, available: true };
  try {
    const rows = await getDb().expiryActionPlan.findMany({
      where: { organisationId: context.organisationId, restaurantLocationId: context.locationId, batchId: { in: [...batchIds] } },
      select: { batchId: true, ...planSelect },
    });
    for (const row of rows) plans.set(row.batchId, actionView(row));
    return { plans, available: true };
  } catch (error) {
    // The stock screens still work while the additive plans migration is pending.
    if (!missingInventorySchema(error)) throw error;
    return { plans, available: false };
  }
}

export async function productActionPlans(context: Pick<InventoryContext, "organisationId" | "locationId">, productId: string) {
  try {
    const rows = await getDb().expiryActionPlan.findMany({
      where: { organisationId: context.organisationId, restaurantLocationId: context.locationId, batch: { productId } },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: 9,
      select: { ...planSelect, unit: true, batch: { select: { internalCode: true, manufacturerBatchNumber: true } } },
    });
    return { items: rows.slice(0, 8).map((row) => ({ plan: actionView(row), unit: row.unit, batchCode: row.batch.internalCode, batchLabel: row.batch.manufacturerBatchNumber ?? row.batch.internalCode })), hasMore: rows.length > 8 };
  } catch (error) {
    if (!missingInventorySchema(error)) throw error;
    return { items: [], hasMore: false };
  }
}
