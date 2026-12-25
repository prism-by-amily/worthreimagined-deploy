import "server-only";
import { randomUUID } from "node:crypto";
import { Prisma, type Supplier } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { currentChecks } from "@/lib/allergens/batches";
import { recordHold } from "@/lib/allergens/service";
import { createSupplier } from "@/lib/inventory/catalogue";
import { locationContext, type InventoryContext } from "@/lib/inventory/context";
import { InventoryError } from "@/lib/inventory/errors";
import { Decimal, normaliseName } from "@/lib/inventory/quantities";
import { hash, stockTransaction } from "@/lib/stock/transaction";
import { DELIVERY_PAGE_SIZE, holdReason, RECENT_DAYS, similarKey, SUPPLIER_PAGE_SIZE, type ChangeReportInput, type NewSupplier, type SupplierContact, type SupplierDetails, type SupplierListing, type SupplierRow, type SupplierSearch, type SupplierUpdate } from "./suppliers";

type Tx = Prisma.TransactionClient;
const PRODUCT_LIMIT = 200, REPORT_LIMIT = 20;

/** One read-only view of the restaurant, for managers there. */
async function managerRead<T>(context: InventoryContext, read: (tx: Tx, fresh: InventoryContext) => Promise<T>) {
  return getDb().$transaction(async (tx) => {
    const fresh = await locationContext(context.userId, context.locationId, tx);
    if (fresh.organisationId !== context.organisationId) throw new InventoryError(409, "The restaurant changed. Reload this page.");
    if (!fresh.canManage) throw new InventoryError(404, "This isn’t available for your role.", { access: "role" });
    return read(tx, fresh);
  }, { isolationLevel: "RepeatableRead" });
}
function managerWrite<T>(context: InventoryContext, expectedLocationId: string, write: (tx: Tx, fresh: InventoryContext) => Promise<T>) {
  return stockTransaction(context, expectedLocationId, async (tx, fresh) => {
    if (!fresh.canManage) throw new InventoryError(403, "Only a manager can change suppliers.");
    return write(tx, fresh);
  }, "read");
}

const contactView = (supplier: Supplier): SupplierContact => ({
  id: supplier.id, name: supplier.name, accountReference: supplier.accountReference, email: supplier.email, phone: supplier.phone, revision: supplier.revision, archived: supplier.archivedAt !== null,
});
async function findSupplier(tx: Tx, fresh: InventoryContext, id: string) {
  const supplier = await tx.supplier.findFirst({ where: { id, organisationId: fresh.organisationId } });
  if (!supplier) throw new InventoryError(404, "Supplier not found.");
  return supplier;
}
const recentStart = () => new Date(Date.now() - RECENT_DAYS * 86_400_000);
const hasProblem = {
  rejected: Prisma.sql`b.rejected_quantity > 0`, quarantined: Prisma.sql`b.quarantined_quantity > 0`,
  batch: Prisma.sql`b.manufacturer_batch_number IS NULL`, date: Prisma.sql`(b.printed_expiry_date IS NULL AND b.date_type <> 'NOT_APPLICABLE')`,
};
/** Kept in step with `itemProblems` in suppliers.ts. */
const problemItem = Prisma.sql`(${hasProblem.rejected} OR ${hasProblem.quarantined} OR ${hasProblem.batch} OR ${hasProblem.date})`;

/** The organisation's suppliers, with what each delivered to this restaurant. */
export async function listSuppliers(context: InventoryContext, search: SupplierSearch): Promise<SupplierListing> {
  return managerRead(context, async (tx, fresh) => {
    const match = Prisma.sql`s.organisation_id = ${fresh.organisationId}::uuid AND strpos(lower(concat_ws(' ', s.name, s.account_reference, s.email, s.phone)), lower(${search.q})) > 0`;
    const [counts] = await tx.$queryRaw<{ active: number; archived: number }[]>(Prisma.sql`
      SELECT count(*) FILTER (WHERE s.archived_at IS NULL)::int AS active, count(*) FILTER (WHERE s.archived_at IS NOT NULL)::int AS archived FROM suppliers s WHERE ${match}`);
    const total = counts[search.view], pages = Math.max(1, Math.ceil(total / SUPPLIER_PAGE_SIZE)), page = Math.min(search.page, pages);
    const rows = await tx.$queryRaw<(Omit<SupplierRow, "lastDeliveryAt"> & { lastDeliveryAt: Date | null })[]>(Prisma.sql`
      WITH shown AS (
        SELECT s.* FROM suppliers s WHERE ${match} AND ${search.view === "archived" ? Prisma.sql`s.archived_at IS NOT NULL` : Prisma.sql`s.archived_at IS NULL`}
        ORDER BY lower(s.name), s.id LIMIT ${SUPPLIER_PAGE_SIZE} OFFSET ${(page - 1) * SUPPLIER_PAGE_SIZE}
      )
      SELECT s.id, s.name, s.account_reference AS "accountReference", s.email, s.phone, s.revision, s.archived_at IS NOT NULL AS archived, d."lastDeliveryAt", d.deliveries, p.problems
      FROM shown s
      CROSS JOIN LATERAL (
        SELECT max(r.received_at) AS "lastDeliveryAt", count(*)::int AS deliveries FROM stock_receipts r
        WHERE r.supplier_id = s.id AND r.organisation_id = s.organisation_id AND r.restaurant_location_id = ${fresh.locationId}::uuid
      ) d
      CROSS JOIN LATERAL (
        SELECT count(*)::int AS problems FROM stock_receipts r
        JOIN inventory_batches b ON b.receipt_id = r.id AND b.organisation_id = r.organisation_id AND b.restaurant_location_id = r.restaurant_location_id
        WHERE r.supplier_id = s.id AND r.organisation_id = s.organisation_id AND r.restaurant_location_id = ${fresh.locationId}::uuid AND r.received_at >= ${recentStart()} AND ${problemItem}
      ) p
      ORDER BY lower(s.name), s.id`);
    const location = await tx.restaurantLocation.findUniqueOrThrow({ where: { id: fresh.locationId }, select: { name: true } });
    return {
      items: rows.map((row) => ({ ...row, lastDeliveryAt: row.lastDeliveryAt?.toISOString() ?? null })), search: { ...search, page }, counts, total, pages,
      locationId: fresh.locationId, locationName: location.name, timeZone: fresh.timeZone,
    };
  });
}

/** One supplier. Contact details are the organisation's; deliveries, value and problems are this restaurant's only. */
export async function getSupplier(context: InventoryContext, id: string, wantedPage = 1): Promise<SupplierDetails> {
  return managerRead(context, async (tx, fresh) => {
    const supplier = await findSupplier(tx, fresh, id), scope = { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId };
    const here = Prisma.sql`r.supplier_id = ${supplier.id}::uuid AND r.organisation_id = ${fresh.organisationId}::uuid AND r.restaurant_location_id = ${fresh.locationId}::uuid`;
    const items = Prisma.sql`stock_receipts r JOIN inventory_batches b ON b.receipt_id = r.id AND b.organisation_id = r.organisation_id AND b.restaurant_location_id = r.restaurant_location_id WHERE ${here}`;
    const since = recentStart();
    const location = await tx.restaurantLocation.findUniqueOrThrow({ where: { id: fresh.locationId }, select: { name: true } });
    const total = await tx.stockReceipt.count({ where: { ...scope, supplierId: supplier.id } });
    const pages = Math.max(1, Math.ceil(total / DELIVERY_PAGE_SIZE)), page = Math.min(wantedPage, pages);
    const receipts = await tx.stockReceipt.findMany({
      where: { ...scope, supplierId: supplier.id }, orderBy: [{ receivedAt: "desc" }, { id: "desc" }], take: DELIVERY_PAGE_SIZE, skip: (page - 1) * DELIVERY_PAGE_SIZE,
      select: { id: true, receivedAt: true, invoiceReference: true, notes: true, expected: { select: { expectedAt: true } }, batches: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: {
        id: true, unit: true, receivedQuantity: true, rejectedQuantity: true, quarantinedQuantity: true, manufacturerBatchNumber: true, missingBatchReason: true,
        dateType: true, printedExpiryDate: true, missingDateReason: true, dispositionReason: true, product: { select: { name: true } },
      } } },
    });
    const [facts] = await tx.$queryRaw<Omit<SupplierDetails["recent"], "values">[]>(Prisma.sql`
      SELECT count(DISTINCT r.id)::int AS deliveries, count(*)::int AS items, count(*) FILTER (WHERE ${problemItem})::int AS problems,
        count(*) FILTER (WHERE ${hasProblem.rejected})::int AS rejected, count(*) FILTER (WHERE ${hasProblem.quarantined})::int AS quarantined,
        count(*) FILTER (WHERE ${hasProblem.batch})::int AS batch, count(*) FILTER (WHERE ${hasProblem.date})::int AS date,
        count(*) FILTER (WHERE b.total_purchase_cost IS NULL)::int AS unpriced
      FROM ${items} AND r.received_at >= ${since}`);
    // Different currencies are never added together.
    const values = await tx.$queryRaw<{ currency: string; total: string }[]>(Prisma.sql`
      SELECT b.currency, sum(b.total_purchase_cost)::text AS total FROM ${items} AND r.received_at >= ${since} AND b.total_purchase_cost IS NOT NULL GROUP BY b.currency ORDER BY b.currency`);
    const products = await tx.$queryRaw<{ id: string; name: string; brand: string | null }[]>(Prisma.sql`
      SELECT p.id, p.name, p.brand FROM products p
      WHERE p.organisation_id = ${fresh.organisationId}::uuid AND p.archived_at IS NULL AND EXISTS (SELECT 1 FROM ${items} AND b.product_id = p.id)
      ORDER BY lower(p.name), p.id LIMIT ${PRODUCT_LIMIT + 1}`);
    const checks = await currentChecks(tx, fresh.organisationId, products.map((product) => product.id));
    const reports = await tx.supplierChangeReport.findMany({
      where: { organisationId: fresh.organisationId, supplierId: supplier.id }, orderBy: [{ recordedAt: "desc" }, { id: "desc" }], take: REPORT_LIMIT,
      select: { id: true, details: true, recordedAt: true, products: { select: { check: { select: { product: { select: { name: true } } } } } } },
    });
    return {
      supplier: contactView(supplier), locationId: fresh.locationId, locationName: location.name, timeZone: fresh.timeZone,
      recent: { ...facts, values: values.map((value) => ({ currency: value.currency, total: new Decimal(value.total).toFixed() })) },
      deliveries: receipts.map((receipt) => ({
        id: receipt.id, receivedAt: receipt.receivedAt.toISOString(), expectedAt: receipt.expected?.expectedAt.toISOString() ?? null, invoice: receipt.invoiceReference, notes: receipt.notes,
        items: receipt.batches.map((batch) => ({
          id: batch.id, product: batch.product.name, unit: batch.unit, received: batch.receivedQuantity.toFixed(), rejected: batch.rejectedQuantity.toFixed(), quarantined: batch.quarantinedQuantity.toFixed(),
          batchNumber: batch.manufacturerBatchNumber, dateType: batch.dateType, printedDate: batch.printedExpiryDate?.toISOString() ?? null,
          reason: batch.dispositionReason, batchReason: batch.missingBatchReason, dateReason: batch.missingDateReason,
        })),
      })), page, pages, total,
      products: products.slice(0, PRODUCT_LIMIT).map((product) => ({ ...product, check: checks.get(product.id)?.status ?? null })), moreProducts: products.length > PRODUCT_LIMIT,
      reports: reports.map((report) => ({ id: report.id, details: report.details, recordedAt: report.recordedAt.toISOString(), products: report.products.map(({ check }) => check.product.name).sort((a, b) => a.localeCompare(b)) })),
    };
  });
}

/** Suppliers whose name reads the same. Two real suppliers can share one, so this only ever asks. */
async function similarTo(tx: Tx, organisationId: string, name: string, exceptId?: string) {
  const key = similarKey(name);
  const suppliers = await tx.supplier.findMany({ where: { organisationId, ...(exceptId ? { id: { not: exceptId } } : {}) }, orderBy: [{ name: "asc" }, { id: "asc" }], select: { id: true, name: true, accountReference: true, email: true, phone: true, archivedAt: true } });
  return suppliers.filter((supplier) => similarKey(supplier.name) === key).sort((a, b) => Number(a.archivedAt !== null) - Number(b.archivedAt !== null))
    .map(({ archivedAt, ...supplier }) => ({ ...supplier, archived: archivedAt !== null }));
}
async function askAboutSimilar(tx: Tx, fresh: InventoryContext, name: string, exceptId?: string) {
  const [similar] = await similarTo(tx, fresh.organisationId, name, exceptId);
  if (similar) throw new InventoryError(409, `${similar.name} is already ${similar.archived ? "saved, but archived" : "a supplier"}. Is this the same one?`, { similarId: similar.id, similarName: similar.name });
}
/** For the delivery form, so a supplier isn't added a second time. */
export async function findSimilarSuppliers(context: InventoryContext, name: string) {
  return { items: (await similarTo(getDb(), context.organisationId, name.slice(0, 150))).slice(0, 5) };
}

/** Anyone who takes deliveries can add a supplier. A retry finds the first save and asks, so it can't add a second. */
export async function addSupplier(context: InventoryContext, { draft, confirmSimilar }: NewSupplier): Promise<SupplierContact> {
  return stockTransaction(context, context.locationId, async (tx, fresh) => {
    if (!confirmSimilar) await askAboutSimilar(tx, fresh, draft.name);
    return contactView(await createSupplier(tx, fresh, draft));
  });
}

export async function updateSupplier(context: InventoryContext, id: string, input: SupplierUpdate): Promise<SupplierContact> {
  return managerWrite(context, input.expectedLocationId, async (tx, fresh) => {
    const supplier = await findSupplier(tx, fresh, id), archive = input.action === "ARCHIVE";
    const done = input.action === "EDIT"
      ? (["name", "accountReference", "email", "phone"] as const).every((key) => supplier[key] === input.draft[key])
      : (supplier.archivedAt !== null) === archive;
    // The saved details already say this, so a retry after a lost reply succeeds without writing again.
    if (done && [input.expectedRevision, input.expectedRevision + 1].includes(supplier.revision)) return contactView(supplier);
    if (supplier.revision !== input.expectedRevision) throw new InventoryError(409, "Someone else changed this supplier. Reload to see the latest before saving.");
    if (input.action === "EDIT" && !input.confirmSimilar && similarKey(input.draft.name) !== similarKey(supplier.name)) await askAboutSimilar(tx, fresh, input.draft.name, supplier.id);
    if (input.action === "RESTORE" && !input.confirmSimilar) await askAboutSimilar(tx, fresh, supplier.name, supplier.id);
    return contactView(await tx.supplier.update({ where: { id: supplier.id }, data: {
      ...(input.action === "EDIT" ? { ...input.draft, normalisedName: normaliseName(input.draft.name) } : { archivedAt: archive ? new Date() : null }), revision: supplier.revision + 1,
    } }));
  });
}

/** Records what a supplier said and puts every product named on allergen hold. All of it is saved, or none. */
export async function reportChange(context: InventoryContext, supplierId: string, input: ChangeReportInput): Promise<{ id: string; products: number }> {
  const { requestKey, ...content } = input, payloadHash = hash({ supplierId, ...content });
  return managerWrite(context, input.expectedLocationId, async (tx, fresh) => {
    const supplier = await findSupplier(tx, fresh, supplierId);
    const replay = await tx.supplierChangeReport.findUnique({ where: { organisationId_requestKey: { organisationId: fresh.organisationId, requestKey } }, select: { id: true, payloadHash: true, _count: { select: { products: true } } } });
    if (replay) {
      if (replay.payloadHash !== payloadHash) throw new InventoryError(409, "This request was already used for a different report. Reload this page.");
      return { id: replay.id, products: replay._count.products };
    }
    const found = await tx.product.count({ where: { id: { in: input.productIds }, organisationId: fresh.organisationId, archivedAt: null } });
    if (found !== input.productIds.length) throw new InventoryError(404, "One of these products isn’t in your catalogue any more. Reload this page.");
    const report = await tx.supplierChangeReport.create({ data: { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId, supplierId: supplier.id, details: input.details, requestKey, payloadHash, recordedBy: fresh.userId }, select: { id: true } });
    const last = new Map((await tx.productAllergenCheck.findMany({ where: { organisationId: fresh.organisationId, productId: { in: input.productIds } }, distinct: ["productId"], orderBy: [{ productId: "asc" }, { revision: "desc" }], select: { productId: true, revision: true, detailsRevision: true } })).map((check) => [check.productId, check]));
    const evidence = holdReason(supplier.name, input.details), held: Prisma.SupplierChangeReportProductCreateManyInput[] = [];
    for (const productId of input.productIds) {
      const check = await recordHold(tx, fresh, productId, last.get(productId) ?? null, { evidence, requestKey: randomUUID(), payloadHash });
      held.push({ reportId: report.id, organisationId: fresh.organisationId, productId, checkId: check.id });
    }
    await tx.supplierChangeReportProduct.createMany({ data: held });
    return { id: report.id, products: held.length };
  });
}
