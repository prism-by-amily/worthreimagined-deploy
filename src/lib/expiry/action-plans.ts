import "server-only";
import { createHash } from "node:crypto";
import { getDb } from "@/lib/db";
import { locationContext, type InventoryContext } from "@/lib/inventory/context";
import { InventoryError } from "@/lib/inventory/errors";
import { Decimal } from "@/lib/inventory/quantities";
import type { ActionInput, ActionView } from "./actions";
import { validateActionPlan } from "./actions";

export const planSelect = { id: true, kind: true, status: true, quantity: true, dueAt: true, notes: true, revision: true, updatedAt: true } as const;
export function actionView(plan: { id: string; kind: ActionView["kind"]; status: ActionView["status"]; quantity: { toFixed(): string }; dueAt: Date; notes: string; revision: number; updatedAt: Date }): ActionView {
  return { id: plan.id, kind: plan.kind, status: plan.status, notes: plan.notes, revision: plan.revision, quantity: plan.quantity.toFixed(), dueAt: plan.dueAt.toISOString(), updatedAt: plan.updatedAt.toISOString() };
}

export async function getActionPlan(context: InventoryContext, batchId: string) {
  const batch = await getDb().inventoryBatch.findFirst({ where: { id: batchId, organisationId: context.organisationId, restaurantLocationId: context.locationId }, select: { id: true } });
  if (!batch) throw new InventoryError(404, "Stock batch not found.");
  const plan = await getDb().expiryActionPlan.findFirst({ where: { batchId, organisationId: context.organisationId, restaurantLocationId: context.locationId }, select: { ...planSelect,
    events: { orderBy: { revision: "desc" }, take: 20, select: { revision: true, kind: true, status: true, quantity: true, dueAt: true, notes: true, recordedAt: true } },
  } });
  return { plan: plan ? actionView(plan) : null, history: plan?.events.map((event) => ({ ...event, quantity: event.quantity.toFixed(), dueAt: event.dueAt.toISOString(), recordedAt: event.recordedAt.toISOString() })) ?? [] };
}

export async function saveActionPlan(context: InventoryContext, batchId: string, input: ActionInput) {
  const hash = createHash("sha256").update(JSON.stringify({ batchId, ...input })).digest("hex");
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await getDb().$transaction(async (tx) => {
        const fresh = await locationContext(context.userId, context.locationId, tx);
        if (fresh.organisationId !== context.organisationId || fresh.locationId !== input.expectedLocationId) throw new InventoryError(409, "The restaurant changed. Reload the action plan.");
        if (!fresh.canManage) throw new InventoryError(403, "Only an owner or admin can manage expiry action plans.");
        const scope = { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId };
        const replay = await tx.expiryActionEvent.findUnique({ where: { organisationId_restaurantLocationId_requestKey: { ...scope, requestKey: input.requestKey } }, select: { payloadHash: true, plan: { select: planSelect } } });
        if (replay) {
          if (replay.payloadHash !== hash) throw new InventoryError(409, "This request key was already used for a different action.");
          return { plan: actionView(replay.plan), replayed: true };
        }
        const batch = await tx.inventoryBatch.findFirst({ where: { id: batchId, ...scope }, select: { id: true, trackingMode: true, unit: true, dateType: true, printedExpiryDate: true, printedDeadlineAt: true, bulkAvailableQuantity: true, bulkQuarantinedQuantity: true } });
        if (!batch) throw new InventoryError(404, "Stock batch not found.");
        const previous = await tx.expiryActionPlan.findUnique({ where: { batchId }, select: planSelect });
        const groups = batch.trackingMode === "PACKAGED" ? await tx.inventoryContainer.groupBy({
          by: ["state", "disposition"], where: { batchId, ...scope, disposition: { in: ["ACCEPTED", "QUARANTINED"] }, state: { notIn: ["CONSUMED", "DISCARDED"] }, remainingQuantity: { gt: 0 } }, _sum: { remainingQuantity: true },
        }) : [];
        const remaining = batch.trackingMode === "BULK" ? batch.bulkAvailableQuantity.plus(batch.bulkQuarantinedQuantity) : groups.reduce((sum, group) => sum.plus(group._sum.remainingQuantity ?? 0), new Decimal(0));
        const eligible = batch.trackingMode === "BULK" ? batch.bulkAvailableQuantity : groups.filter((group) => group.state === "SEALED" && group.disposition === "ACCEPTED").reduce((sum, group) => sum.plus(group._sum.remainingQuantity ?? 0), new Decimal(0));
        validateActionPlan(input, { dateType: batch.dateType, printedDate: batch.printedExpiryDate?.toISOString() ?? null, printedDeadlineAt: batch.printedDeadlineAt?.toISOString() ?? null, remaining: remaining.toFixed(), eligible: eligible.toFixed(), unit: batch.unit, timeZone: fresh.timeZone }, new Date().toISOString(), previous ? actionView(previous) : null);
        const data = { kind: input.kind, status: input.status, quantity: input.quantity, dueAt: new Date(input.dueAt), notes: input.notes, revision: (previous?.revision ?? 0) + 1 };
        const plan = previous
          ? await tx.expiryActionPlan.update({ where: { id: previous.id, revision: input.expectedRevision }, data, select: planSelect })
          : await tx.expiryActionPlan.create({ data: { ...scope, batchId, unit: batch.unit, createdBy: fresh.userId, ...data }, select: planSelect });
        await tx.expiryActionEvent.create({ data: { ...scope, planId: plan.id, requestKey: input.requestKey, payloadHash: hash, recordedBy: fresh.userId, ...data } });
        return { plan: actionView(plan), replayed: false };
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && ["P2034", "P2002", "P2025"].includes(String(error.code))) {
        if (attempt < 2) continue;
        throw new InventoryError(409, "This plan changed while saving. Reload and try again.");
      }
      throw error;
    }
  }
  throw new InventoryError(409, "Reload the action plan and try again.");
}
