import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import type { InventoryContext } from "@/lib/inventory/context";
import { InventoryError } from "@/lib/inventory/errors";
import { hash, scope, stockTransaction } from "@/lib/stock/transaction";
import { checkExpectedTime, type ExpectedDelivery, type ExpectedUpdate, type NewExpectedDelivery } from "./expected";
import { archivedMessage } from "./suppliers";

type Tx = Prisma.TransactionClient;
const fields = { id: true, supplierId: true, expectedAt: true, revision: true, supplier: { select: { name: true } } } as const;
type Row = Prisma.ExpectedDeliveryGetPayload<{ select: typeof fields }>;
const view = ({ expectedAt, supplier, ...row }: Row): ExpectedDelivery => ({ ...row, supplier: supplier.name, expectedAt: expectedAt.toISOString() });

/** What is still due at this restaurant, soonest first. Staff see it too, to say which one they are receiving. */
export async function listExpected(context: InventoryContext, supplierId?: string): Promise<ExpectedDelivery[]> {
  return (await getDb().expectedDelivery.findMany({ where: { ...scope(context), status: "EXPECTED", ...(supplierId ? { supplierId } : {}) }, orderBy: [{ expectedAt: "asc" }, { id: "asc" }], select: fields })).map(view);
}

function managerWrite<T>(context: InventoryContext, expectedLocationId: string, write: (tx: Tx, fresh: InventoryContext) => Promise<T>) {
  return stockTransaction(context, expectedLocationId, async (tx, fresh) => {
    if (!fresh.canManage) throw new InventoryError(403, "Only a manager can plan deliveries.");
    return write(tx, fresh);
  }, "read");
}
/** The supplier must be one we still use, and not already due at that exact time. */
async function checkPlan(tx: Tx, fresh: InventoryContext, plan: { supplierId: string; expectedAt: string }, exceptId?: string) {
  const supplier = await tx.supplier.findFirst({ where: { id: plan.supplierId, organisationId: fresh.organisationId }, select: { name: true, archivedAt: true } });
  if (!supplier) throw new InventoryError(404, "Supplier not found.");
  if (supplier.archivedAt) throw new InventoryError(409, archivedMessage(supplier.name));
  checkExpectedTime(plan.expectedAt, new Date());
  const same = await tx.expectedDelivery.findFirst({ where: { ...scope(fresh), ...plan, status: "EXPECTED", ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { id: true } });
  if (same) throw new InventoryError(409, `${supplier.name} is already expected at that time.`);
}

export async function addExpected(context: InventoryContext, input: NewExpectedDelivery): Promise<ExpectedDelivery> {
  const { requestKey, expectedLocationId, ...plan } = input, payloadHash = hash({ expectedLocationId, ...plan });
  return managerWrite(context, expectedLocationId, async (tx, fresh) => {
    const replay = await tx.expectedDelivery.findUnique({ where: { organisationId_requestKey: { organisationId: fresh.organisationId, requestKey } }, select: { ...fields, payloadHash: true } });
    if (replay) {
      const { payloadHash: saved, ...row } = replay;
      if (saved !== payloadHash) throw new InventoryError(409, "This request was already used for a different delivery. Reload this page.");
      return view(row);
    }
    await checkPlan(tx, fresh, plan);
    return view(await tx.expectedDelivery.create({ data: { ...scope(fresh), ...plan, requestKey, payloadHash, createdBy: fresh.userId, updatedBy: fresh.userId }, select: fields }));
  });
}

const closedAs = { ARRIVED: "ARRIVED", CANCEL: "CANCELLED" } as const;
export async function updateExpected(context: InventoryContext, id: string, input: ExpectedUpdate): Promise<ExpectedDelivery> {
  return managerWrite(context, input.expectedLocationId, async (tx, fresh) => {
    const found = await tx.expectedDelivery.findFirst({ where: { id, ...scope(fresh) }, select: { ...fields, status: true } });
    if (!found) throw new InventoryError(404, "Expected delivery not found.");
    const { status, ...row } = found;
    const done = input.action === "EDIT" ? status === "EXPECTED" && row.supplierId === input.supplierId && row.expectedAt.toISOString() === input.expectedAt : status === closedAs[input.action];
    // The saved row already says this, so a retry after a lost reply succeeds without writing again.
    if (done && [input.expectedRevision, input.expectedRevision + 1].includes(row.revision)) return view(row);
    if (status !== "EXPECTED") throw new InventoryError(409, status === "ARRIVED" ? "This delivery has already arrived. Reload to see the latest." : "This delivery was already removed. Reload to see the latest.");
    if (row.revision !== input.expectedRevision) throw new InventoryError(409, "Someone else changed this delivery. Reload to see the latest before saving.");
    if (input.action === "EDIT") await checkPlan(tx, fresh, { supplierId: input.supplierId, expectedAt: input.expectedAt }, id);
    return view(await tx.expectedDelivery.update({ where: { id }, data: {
      ...(input.action === "EDIT" ? { supplierId: input.supplierId, expectedAt: input.expectedAt } : { status: closedAs[input.action] }), revision: row.revision + 1, updatedBy: fresh.userId,
    }, select: fields }));
  });
}

/** Closes the expected delivery this receipt fulfils, in the same transaction that saves the stock. */
export async function closeExpected(tx: Tx, fresh: InventoryContext, id: string, receipt: { id: string; supplierId: string }) {
  const { count } = await tx.expectedDelivery.updateMany({ where: { id, ...scope(fresh), supplierId: receipt.supplierId, status: "EXPECTED" }, data: { status: "ARRIVED", receiptId: receipt.id, revision: { increment: 1 }, updatedBy: fresh.userId } });
  if (count !== 1) throw new InventoryError(409, "That expected delivery was changed or already closed. Choose again. No stock was added.");
}
