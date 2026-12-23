import "server-only";
import { getDb } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { expiryAttention, retainedStock } from "@/lib/expiry/list";
import { expiryDates } from "@/lib/expiry/presentation";
import { locationContext, requireArea, type InventoryContext } from "@/lib/inventory/context";
import { InventoryError } from "@/lib/inventory/errors";
import { countPlan } from "@/lib/stock/queries";
import { allergensHoldingOffers } from "@/lib/redistribution/service";
import { buildNotices, type HeldAllergens, type LatePlans, type Notifications, type WaitingApprovals } from "./notifications";

const optional = <T>(name: string, load: Promise<T>) => load.catch((error: unknown) => {
  // Losing access is not a loading problem.
  if (error instanceof InventoryError && [401, 403, 404].includes(error.status)) throw error;
  console.error(`Notifications: ${name} could not be loaded.`, error);
  return null;
});

/** Access is read again here, so a manager who has just become staff gets nothing. */
async function managerRead<T>(context: InventoryContext, area: "counts" | "expiry" | "redistribution", read: (tx: Prisma.TransactionClient, scope: { organisationId: string; restaurantLocationId: string }) => Promise<T>) {
  return getDb().$transaction(async (tx) => {
    const fresh = await locationContext(context.userId, context.locationId, tx);
    requireArea(fresh, area);
    if (!fresh.canManage || fresh.organisationId !== context.organisationId) throw new InventoryError(404, "Restaurant location not found.");
    return read(tx, { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId });
  }, { isolationLevel: "RepeatableRead" });
}

const waitingApprovals = (context: InventoryContext): Promise<WaitingApprovals> => managerRead(context, "counts", async (tx, scope) => {
  const { _count, _min } = await tx.stockReconciliation.aggregate({ where: { ...scope, status: "SUBMITTED" }, _count: true, _min: { submittedAt: true } });
  return { count: _count, oldest: _min.submittedAt?.toISOString() ?? null };
});

const latePlans = (context: InventoryContext, asOf: Date): Promise<LatePlans> => managerRead(context, "expiry", async (tx, scope) => {
  const { today } = expiryDates(asOf.toISOString(), context.timeZone);
  const where: Prisma.ExpiryActionPlanWhereInput = {
    ...scope, status: { in: ["PLANNED", "IN_PROGRESS"] }, dueAt: { lte: asOf },
    // Food past its use-by date must come out of use, so never suggest finishing a plan for it.
    batch: { AND: [retainedStock(scope).retained, { OR: [{ dateType: { not: "USE_BY" } }, { printedExpiryDate: null }, { printedExpiryDate: { gte: today } }] }] },
  };
  const [count, first] = await Promise.all([
    tx.expiryActionPlan.count({ where }),
    tx.expiryActionPlan.findFirst({ where, orderBy: [{ dueAt: "asc" }, { id: "asc" }], select: { dueAt: true, batch: { select: { internalCode: true, product: { select: { name: true } } } } } }),
  ]);
  return { count, first: first && { product: first.batch.product.name, code: first.batch.internalCode, dueAt: first.dueAt.toISOString() } };
});

const heldAllergens = (context: InventoryContext, asOf: Date): Promise<HeldAllergens> => managerRead(context, "redistribution", async (tx, scope) => {
  const rows = await allergensHoldingOffers(tx, { organisationId: scope.organisationId, locationId: scope.restaurantLocationId }, asOf);
  return { count: rows.length, first: rows[0] ? { id: rows[0].productId, product: rows[0].name } : null };
});

/** Everything waiting at this restaurant for this person. Staff only ever get their counts. */
export async function notifications(context: InventoryContext): Promise<Notifications> {
  const asOf = new Date(), manager = context.canManage;
  const [counts, dates, approvals, plans, allergens] = await Promise.all([
    optional("today's counts", countPlan(context)),
    manager ? optional("the date reminders", expiryAttention(context)) : undefined,
    manager ? optional("the waiting approvals", waitingApprovals(context)) : undefined,
    manager ? optional("the expiry plans", latePlans(context, asOf)) : undefined,
    manager ? optional("the allergen checks", heldAllergens(context, asOf)) : undefined,
  ]);
  return {
    ...buildNotices({ dates, approvals, plans, allergens, counts: counts && { due: counts.due, urgent: counts.urgent } }, asOf.toISOString(), context.timeZone),
    refreshAt: expiryDates(asOf.toISOString(), context.timeZone).refreshAt,
  };
}
