import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { getDb } from "@/lib/db";
import { Prisma, type Product } from "@/generated/prisma/client";
import { createProduct, createSupplier, sameUnitDimension } from "./catalogue";
import { locationContext, type InventoryContext } from "./context";
import { batchCosts } from "./costs";
import { printedDeadline } from "./deadlines";
import { InventoryError } from "./errors";
import { stockVerification } from "./stock-checks";
import { batchQuantities } from "./quantities";
import { confirmDelivery } from "@/lib/allergens/batches";
import { closeExpected } from "@/lib/suppliers/expected-service";
import type { RegistrationInput, RegistrationResult } from "./types";

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") return "{" + Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",") + "}";
  return JSON.stringify(value);
}

function retryable(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  if ("code" in error && (error.code === "P2034" || error.code === "40001" || error.code === "40P01")) return true;
  if ("originalCode" in error && (error.originalCode === "40001" || error.originalCode === "40P01")) return true;
  return "cause" in error ? retryable(error.cause) : false;
}


async function checkedStorage(tx: Prisma.TransactionClient, context: InventoryContext, id: string | null, type: Product["storageType"], quarantine: boolean) {
  if (!id) return null;
  const storage = await tx.storageLocation.findFirst({ where: { id, organisationId: context.organisationId, restaurantLocationId: context.locationId, archivedAt: null } });
  if (!storage) throw new InventoryError(404, "Storage location not found.");
  if (storage.type !== type || storage.quarantine !== quarantine) throw new InventoryError(422, quarantine ? "Choose compatible quarantine storage." : "Choose compatible usable-stock storage.");
  return storage.id;
}

async function savedResult(tx: Prisma.TransactionClient, receiptId: string, context: InventoryContext, replayed: boolean): Promise<RegistrationResult> {
  const batches = await tx.inventoryBatch.findMany({ where: { receiptId, organisationId: context.organisationId, restaurantLocationId: context.locationId }, select: { id: true, internalCode: true }, orderBy: { createdAt: "asc" } });
  const containerCount = await tx.inventoryContainer.count({ where: { organisationId: context.organisationId, restaurantLocationId: context.locationId, batch: { receiptId } } });
  return { receiptId, batchIds: batches.map((b) => b.id), batchCodes: batches.map((b) => b.internalCode), containerCount, replayed };
}

async function replay(context: InventoryContext, key: string, payloadHash: string) {
  const fresh = await locationContext(context.userId, context.locationId);
  if (!fresh.canRegisterStock) throw new InventoryError(403, "Stock registration access has changed.");
  const existing = await getDb().stockRegistrationRequest.findUnique({ where: { organisationId_restaurantLocationId_key: { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId, key } } });
  if (!existing) return null;
  if (existing.payloadHash !== payloadHash || existing.recordedBy !== fresh.userId) throw new InventoryError(409, "This submission key was already used for different input. Start a new registration.");
  return savedResult(getDb(), existing.receiptId, fresh, true);
}

export async function registerStock(context: InventoryContext, input: RegistrationInput, key: string): Promise<RegistrationResult> {
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(key)) throw new InventoryError(400, "A valid Idempotency-Key is required.");
  if (input.expectedLocationId !== context.locationId) throw new InventoryError(409, "The restaurant location changed. Review this receipt before saving.");
  const now = new Date();
  if (new Date(input.receivedAt).getTime() > now.getTime() + 300000) throw new InventoryError(422, "Received time cannot be in the future.");
  const payloadHash = createHash("sha256").update(canonicalJson(input)).digest("hex");
  const prior = await replay(context, key, payloadHash);
  if (prior) return prior;

  for (let attempt = 0; ; attempt++) {
    try {
      return await getDb().$transaction(async (tx) => {
        const fresh = await locationContext(context.userId, context.locationId, tx);
        if (!fresh.canRegisterStock) throw new InventoryError(403, "You do not have permission to register stock here.");
        if (fresh.organisationId !== context.organisationId) throw new InventoryError(409, "The organisation context changed.");
        const existing = await tx.stockRegistrationRequest.findUnique({ where: { organisationId_restaurantLocationId_key: { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId, key } } });
        if (existing) {
          if (existing.payloadHash !== payloadHash || existing.recordedBy !== fresh.userId) throw new InventoryError(409, "This submission key was already used for different input.");
          return savedResult(tx, existing.receiptId, fresh, true);
        }
        const supplier = "id" in input.supplier
          ? await tx.supplier.findFirst({ where: { id: input.supplier.id, organisationId: fresh.organisationId, archivedAt: null } })
          : await createSupplier(tx, fresh, input.supplier.draft);
        if (!supplier) throw new InventoryError(404, "Supplier not found.");
        const buckets = new Set<string>();
        for (const batch of input.batches) {
          const q = batchQuantities(batch);
          if (q.accepted.gt(0)) buckets.add("ACCEPTED");
          if (q.rejected.gt(0)) buckets.add("REJECTED");
          if (q.quarantined.gt(0)) buckets.add("QUARANTINED");
        }
        const receipt = await tx.stockReceipt.create({ data: { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId, supplierId: supplier.id, receivedAt: new Date(input.receivedAt), recordedAt: now, recordedBy: fresh.userId, invoiceReference: input.invoiceReference, notes: input.notes, acceptanceSummary: buckets.size === 1 ? [...buckets][0] : "PARTIAL" } });
        if (input.expectedDeliveryId) await closeExpected(tx, fresh, input.expectedDeliveryId, receipt);
        const draftProducts = new Map<string, Product>();
        for (const batch of input.batches) {
          const draftKey = "draft" in batch.product ? canonicalJson(batch.product.draft) : null;
          const product = "id" in batch.product
            ? await tx.product.findFirst({ where: { id: batch.product.id, organisationId: fresh.organisationId, archivedAt: null } })
            : draftProducts.get(draftKey!) ?? await createProduct(tx, fresh, batch.product.draft);
          if (!product) throw new InventoryError(404, "Product not found.");
          if (draftKey) draftProducts.set(draftKey, product);
          if (product.trackingMode !== batch.trackingMode || !sameUnitDimension(product.unit, batch.unit)) throw new InventoryError(422, "Product tracking mode and measurement dimension must match the received stock.");
          if (batch.cost && batch.cost.currency !== fresh.currency) throw new InventoryError(422, "Purchase currency must match the restaurant currency.");
          const q = batchQuantities(batch);
          const deadline = printedDeadline(batch.printedExpiryDate, fresh.timeZone);
          const flags = stockVerification(product, batch, deadline, fresh, now);
          if (q.accepted.gt(0) && batch.dateType === "USE_BY" && deadline && new Date(input.receivedAt) >= deadline) throw new InventoryError(422, "Stock received after its use-by deadline cannot be accepted.");
          const storageLocationId = await checkedStorage(tx, fresh, batch.storageLocationId, product.storageType, false);
          const quarantineStorageLocationId = await checkedStorage(tx, fresh, batch.quarantineStorageLocationId, product.storageType, true);
          const cost = batchCosts(batch);
          const productSnapshot = JSON.parse(JSON.stringify(product)) as Prisma.InputJsonObject;
          const created = await tx.inventoryBatch.create({ data: {
            internalCode: `B-${randomUUID()}`, organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId, receiptId: receipt.id, productId: product.id,
            manufacturerBatchNumber: batch.manufacturerBatchNumber, missingBatchReason: batch.missingBatchReason, trackingMode: batch.trackingMode, quantityQuality: batch.quantityQuality,
            unit: q.unit, quantityPerContainer: q.capacity, receivedContainerCount: batch.receivedContainerCount, acceptedContainerCount: batch.acceptedContainerCount, rejectedContainerCount: batch.rejectedContainerCount, quarantinedContainerCount: batch.quarantinedContainerCount,
            receivedQuantity: q.received, acceptedQuantity: q.accepted, rejectedQuantity: q.rejected, quarantinedQuantity: q.quarantined, bulkAvailableQuantity: batch.trackingMode === "BULK" ? q.accepted : 0, bulkQuarantinedQuantity: batch.trackingMode === "BULK" ? q.quarantined : 0,
            dateType: batch.dateType, printedExpiryDate: batch.printedExpiryDate ? new Date(`${batch.printedExpiryDate}T00:00:00.000Z`) : null, missingDateReason: batch.missingDateReason, printedDeadlineAt: deadline,
            storageLocationId, quarantineStorageLocationId, packagingCondition: batch.packagingCondition, deliveryTemperature: batch.deliveryTemperature, dispositionReason: batch.dispositionReason, qualityReviewNote: batch.qualityReviewNote,
            verificationFlags: flags, productSnapshot, costBasis: batch.cost?.basis, purchasePrice: batch.cost?.amount, unitPurchaseCost: cost.unitCost, totalPurchaseCost: cost.total, currency: fresh.currency,
          } });
          if (batch.allergenCheckId) await confirmDelivery(tx, fresh, { id: created.id, productId: product.id, name: product.name }, batch.allergenCheckId);
          const ledger: Prisma.StockMovementCreateManyInput[] = [];
          const common = { transactionType: "PURCHASE_RECEIPT" as const, referenceId: receipt.id, organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId, batchId: created.id, unit: q.unit, fromBucket: "EXTERNAL" as const, occurredAt: new Date(input.receivedAt), recordedAt: now, recordedBy: fresh.userId, reason: batch.dispositionReason };
          if (batch.trackingMode === "PACKAGED") {
            const containers: Prisma.InventoryContainerCreateManyInput[] = [];
            for (const [count, disposition, storage, toBucket] of [[batch.acceptedContainerCount!, "ACCEPTED", storageLocationId, "AVAILABLE"], [batch.quarantinedContainerCount!, "QUARANTINED", quarantineStorageLocationId, "QUARANTINED"]] as const) {
              for (let index = 0; index < count; index++) {
                const id = randomUUID();
                containers.push({ id, serial: `C-${randomUUID()}`, organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId, batchId: created.id, storageLocationId: storage, unit: q.unit, initialQuantity: q.capacity!, remainingQuantity: q.capacity!, disposition, state: "SEALED", effectiveDeadlineAt: deadline });
                ledger.push({ ...common, containerId: id, quantity: q.capacity!, toBucket });
              }
            }
            if (containers.length) await tx.inventoryContainer.createMany({ data: containers });
          } else {
            if (q.accepted.gt(0)) ledger.push({ ...common, quantity: q.accepted, toBucket: "AVAILABLE" });
            if (q.quarantined.gt(0)) ledger.push({ ...common, quantity: q.quarantined, toBucket: "QUARANTINED" });
          }
          if (q.rejected.gt(0)) ledger.push({ ...common, quantity: q.rejected, toBucket: "REJECTED" });
          // Snapshot the total retained balance for this batch. Rejected deliveries
          // remain auditable without entering physical on-hand stock.
          let balance = new Prisma.Decimal(0);
          for (const movement of ledger) {
            movement.previousStockQuantity = balance;
            if (movement.toBucket === "AVAILABLE" || movement.toBucket === "QUARANTINED") balance = balance.plus(movement.quantity.toString());
            movement.updatedStockQuantity = balance;
          }
          if (ledger.length) await tx.stockMovement.createMany({ data: ledger });
        }
        await tx.stockRegistrationRequest.create({ data: { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId, key, payloadHash, recordedBy: fresh.userId, receiptId: receipt.id } });
        return savedResult(tx, receipt.id, fresh, false);
      }, { isolationLevel: "Serializable", maxWait: 5000, timeout: 20000 });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
        const result = await replay(context, key, payloadHash);
        if (result) return result;
      }
      if (attempt < 4 && retryable(error)) continue;
      throw error;
    }
  }
}
