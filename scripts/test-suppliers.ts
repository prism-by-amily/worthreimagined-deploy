// The suppliers page on the isolated synthetic branch: who sees what, archived
// suppliers staying archived, and change reports that hold food everywhere.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/db";
import { parseAllergenInput } from "@/lib/allergens/allergens";
import { getProductAllergens, saveProductAllergens } from "@/lib/allergens/service";
import { saveActionPlan } from "@/lib/expiry/action-plans";
import { searchSuppliers, supplierOptions } from "@/lib/inventory/catalogue";
import { locationContext, type InventoryContext } from "@/lib/inventory/context";
import { detectCsvMapping, readStockCsv } from "@/lib/inventory/csv-import";
import { importStock, parseCsvImportRequest } from "@/lib/inventory/import-stock";
import { registerStock } from "@/lib/inventory/register-stock";
import { parseRegistration } from "@/lib/inventory/validation";
import { parseOfferInput } from "@/lib/redistribution/offers";
import { listPublicOffers } from "@/lib/redistribution/public";
import { createOffer } from "@/lib/redistribution/service";
import { addSupplier, findSimilarSuppliers, getSupplier, listSuppliers, reportChange, updateSupplier } from "@/lib/suppliers/service";
import { parseExpectedUpdate, parseNewExpected } from "@/lib/suppliers/expected";
import { addExpected, listExpected, updateExpected } from "@/lib/suppliers/expected-service";
import { itemProblems, parseChangeReport, parseNewSupplier, parseSupplierUpdate, type SupplierSearch } from "@/lib/suppliers/suppliers";

if (process.env.WORTH_ACCOUNT_TEST_BRANCH !== "br-cold-rain-bj6nklai" || !new URL(process.env.DATABASE_URL!).hostname.startsWith("ep-calm-moon-bjxk2wdd")) throw new Error("Only run this test on the isolated synthetic branch.");
const db = getDb();
const run = randomUUID().slice(0, 8), owner = `supplier-owner-${run}`, staff = `supplier-staff-${run}`;
const pass = (step: string) => console.log(`PASS ${step}`);
const status = (expected: number) => (error: { status: number }) => { assert.equal(error.status, expected); return true; };
const organisation = (name: string, userId: string) => db.organisation.create({ data: { name: `${name} synthetic ${run}`, slug: `${name.toLowerCase()}-${run}`, memberships: { create: { userId, role: "OWNER" } } } });

try {
  const org = await organisation("Suppliers", owner), scope = { organisationId: org.id };
  await db.accountProfile.create({ data: { userId: owner, kind: "ORGANISATION" } });
  const address = { addressLine1: "4 Test Street", town: `Supplierton-${run}`, postcode: "LS1 6DT" };
  const [kitchen, second] = await Promise.all(["Supplier test kitchen", "Supplier test second kitchen"].map((name) => db.restaurantLocation.create({ data: { ...scope, name, ...address } })));
  const store = async (locationId: string, quarantine = false) => (await db.storageLocation.create({ data: { ...scope, restaurantLocationId: locationId, name: quarantine ? "Hold shelf" : "Dry store", type: "AMBIENT", quarantine } })).id;
  const [dry, secondDry, holdShelf] = await Promise.all([store(kitchen.id), store(second.id), store(kitchen.id, true)]);
  await db.membership.create({ data: { ...scope, userId: staff, role: "MEMBER" } });
  await db.locationMembership.create({ data: { ...scope, userId: staff, restaurantLocationId: kitchen.id, role: "STAFF" } });
  const makeProduct = (name: string) => db.product.create({ data: { ...scope, name: `${name} ${run}`, normalisedName: `${name} ${run}`.toLowerCase(), trackingMode: "BULK", unit: "KG", storageType: "AMBIENT", createdBy: owner } });
  const [pesto, flour, rice] = await Promise.all(["Pesto", "Flour", "Rice"].map(makeProduct));
  const at = await locationContext(owner, kitchen.id), atSecond = await locationContext(owner, second.id), staffAt = await locationContext(staff, kitchen.id);
  const stranger = `supplier-stranger-${run}`, otherOrg = await organisation("Stranger", stranger);
  const strangerAt = await locationContext(stranger, (await db.restaurantLocation.create({ data: { organisationId: otherOrg.id, name: "Stranger kitchen" } })).id);
  const strangerProduct = await db.product.create({ data: { organisationId: otherOrg.id, name: "Stranger soup", normalisedName: "stranger soup", trackingMode: "BULK", unit: "KG", storageType: "AMBIENT", createdBy: stranger } });
  const list = (search: Partial<SupplierSearch> = {}, context = at) => listSuppliers(context, { q: "", view: "active", page: 1, ...search });
  const picker = async (q = "") => (await searchSuppliers(at, new Request(`http://localhost/api/suppliers?q=${encodeURIComponent(q)}`))).items.map((item) => item.name);
  const update = (id: string, revision: number, body: Record<string, unknown>, context = at) => updateSupplier(context, id, parseSupplierUpdate({ expectedLocationId: context.locationId, expectedRevision: revision, ...body }));
  const day = (ahead: number) => new Date(Date.now() + ahead * 86_400_000).toISOString().slice(0, 10);
  const line = (productId: string, changes: Record<string, unknown> = {}) => ({ product: { id: productId }, trackingMode: "BULK", unit: "KG", manufacturerBatchNumber: `L-${randomUUID().slice(0, 6)}`, quantityQuality: "VERIFIED", receivedQuantity: "10", acceptedQuantity: "10", rejectedQuantity: "0", quarantinedQuantity: "0", dateType: "BEST_BEFORE", printedExpiryDate: day(20), storageLocationId: dry, packagingCondition: "INTACT", ...changes });
  const deliver = (context: InventoryContext, supplier: object, batches: object[], receivedAt = Date.now() - 3_600_000) => registerStock(context, parseRegistration({ expectedLocationId: context.locationId, supplier, receivedAt: new Date(receivedAt).toISOString(), invoiceReference: `SUP-${randomUUID()}`, notes: "Synthetic", batches }), randomUUID());

  // --- Adding, and asking about a name that reads the same ---
  const fresh = await addSupplier(at, parseNewSupplier({ name: "Fresh Foods", email: "orders@example.invalid" }));
  await assert.rejects(addSupplier(staffAt, parseNewSupplier({ name: "FRESH FOODS LTD." })), (error: { status: number; message: string; fields: Record<string, string> }) => { assert.equal(error.status, 409); assert.equal(error.fields.similarId, fresh.id); assert.match(error.message, /Fresh Foods is already a supplier/); return true; });
  assert.equal(await db.supplier.count({ where: scope }), 1, "asking saves nothing, so a retry can't add it twice");
  const spare = await addSupplier(at, parseNewSupplier({ name: "Fresh Foods Ltd", confirmSimilar: true }));
  assert.deepEqual((await findSimilarSuppliers(at, "freshfoods")).items.map((item) => item.id).sort(), [fresh.id, spare.id].sort());
  assert.deepEqual((await findSimilarSuppliers(strangerAt, "Fresh Foods")).items, []);
  const twice = await Promise.allSettled([1, 2].map(() => addSupplier(at, parseNewSupplier({ name: "Double Click Dairy" }))));
  assert.deepEqual(twice.map((result) => result.status).sort(), ["fulfilled", "rejected"]); assert.equal(await db.supplier.count({ where: { ...scope, name: "Double Click Dairy" } }), 1);
  pass("a similar name is asked about, never blocked; the same save sent twice adds one supplier");

  // --- Editing ---
  const edited = await update(fresh.id, 1, { action: "EDIT", name: "Fresh Foods", email: "new@example.invalid", phone: "020 7946 0000" });
  assert.equal(edited.revision, 2);
  assert.equal((await update(fresh.id, 1, { action: "EDIT", name: "Fresh Foods", email: "new@example.invalid", phone: "020 7946 0000" })).revision, 2, "a retry finds it already saved");
  await assert.rejects(update(fresh.id, 1, { action: "EDIT", name: "Fresh Foods", email: "stale@example.invalid" }), status(409)); await assert.rejects(update(fresh.id, 1, { action: "ARCHIVE" }), status(409));
  await assert.rejects(update(fresh.id, 2, { action: "EDIT", name: "Double-Click Dairy" }), /already a supplier/);
  pass("stale edits are refused and retries are safe");

  // --- Deliveries: this restaurant only, with problems and unknown prices said plainly ---
  await deliver(at, { id: fresh.id }, [
    line(pesto.id, { cost: { basis: "TOTAL_BATCH", amount: "12.50", currency: "GBP" } }),
    line(flour.id, { acceptedQuantity: "6", rejectedQuantity: "3", quarantinedQuantity: "1", quarantineStorageLocationId: holdShelf, dispositionReason: "Bags split", cost: { basis: "TOTAL_BATCH", amount: "7.25", currency: "GBP" } }),
    line(rice.id, { manufacturerBatchNumber: null, missingBatchReason: "Not on the sack" }),
  ]);
  await deliver(at, { id: fresh.id }, [line(pesto.id, { acceptedQuantity: "0", quarantinedQuantity: "10", storageLocationId: null, quarantineStorageLocationId: holdShelf, dateType: "UNKNOWN", printedExpiryDate: null, missingDateReason: "Smudged", dispositionReason: "Date can't be read" })]);
  await deliver(at, { id: fresh.id }, [line(rice.id, { manufacturerBatchNumber: null, missingBatchReason: "Old", printedExpiryDate: day(200) })], Date.now() - 100 * 86_400_000);
  await deliver(atSecond, { id: fresh.id }, [line(rice.id, { storageLocationId: secondDry, manufacturerBatchNumber: null, missingBatchReason: "Elsewhere", cost: { basis: "TOTAL_BATCH", amount: "99", currency: "GBP" } })]);
  const page = await getSupplier(at, fresh.id);
  assert.deepEqual(page.recent, { deliveries: 2, items: 4, problems: 3, rejected: 1, quarantined: 2, batch: 1, date: 1, unpriced: 2, values: [{ currency: "GBP", total: "19.75" }] });
  assert.equal(page.total, 3, "older deliveries stay in the history"); assert.equal(page.deliveries.flatMap((delivery) => delivery.items).length, 5);
  const recentItems = page.deliveries.filter((delivery) => Date.parse(delivery.receivedAt) > Date.now() - 90 * 86_400_000).flatMap((delivery) => delivery.items);
  assert.equal(recentItems.filter((item) => Object.values(itemProblems(item)).some(Boolean)).length, page.recent.problems, "the page and the count agree on what a problem is");
  assert.deepEqual(page.products.map((product) => product.id), [flour.id, pesto.id, rice.id]);
  const elsewhere = await getSupplier(atSecond, fresh.id);
  assert.equal(elsewhere.total, 1); assert.deepEqual(elsewhere.products.map((product) => product.id), [rice.id]); assert.equal(elsewhere.recent.values[0].total, "99"); assert.equal(elsewhere.supplier.email, "new@example.invalid", "contact details are shared");
  const rows = await list(); assert.deepEqual(rows.counts, { active: 3, archived: 0 });
  const row = rows.items.find((item) => item.id === fresh.id); assert.equal(row?.deliveries, 3); assert.equal(row?.problems, 3); assert.equal((await list({}, atSecond)).items.find((item) => item.id === fresh.id)?.problems, 1);
  assert.equal(rows.items.find((item) => item.id === spare.id)?.lastDeliveryAt, null); assert.equal((await list({ q: "%' OR 1=1 --" })).total, 0); assert.equal((await list({ q: "7946" })).total, 1);
  assert.equal((await getSupplier(at, fresh.id, 99)).page, 1);
  pass("deliveries, value and problems are this restaurant's only; missing prices are counted, not treated as zero");

  // --- Who can see it ---
  await assert.rejects(list({}, staffAt), status(404)); await assert.rejects(getSupplier(staffAt, fresh.id), status(404));
  await assert.rejects(update(fresh.id, 2, { action: "ARCHIVE" }, staffAt), status(403));
  assert.equal((await list({}, strangerAt)).total, 0); await assert.rejects(getSupplier(strangerAt, fresh.id), status(404)); await assert.rejects(update(fresh.id, 2, { action: "ARCHIVE" }, strangerAt), status(404));
  pass("staff and other organisations see nothing and change nothing");

  // --- Archiving: hidden from deliveries, history kept, never quietly added again ---
  await update(spare.id, 1, { action: "ARCHIVE" }); await update(spare.id, 1, { action: "ARCHIVE" });
  assert.deepEqual((await list()).counts, { active: 2, archived: 1 }); assert.deepEqual((await list({ view: "archived" })).items.map((item) => item.id), [spare.id]); assert.deepEqual(await picker("fresh"), ["Fresh Foods"]);
  await assert.rejects(deliver(at, { id: spare.id }, [line(rice.id)]), status(404));
  await assert.rejects(deliver(staffAt, { draft: { name: "fresh foods ltd" } }, [line(rice.id)]), /Fresh Foods Ltd is archived/); await assert.rejects(addSupplier(at, parseNewSupplier({ name: "Fresh Foods Ltd", confirmSimilar: true })), /is archived/);
  const file = `product_name,tracking_mode,unit,quantity,batch_number,best_before,storage_type\nImported beans ${run},BULK,KG,5,CSV-1,${day(30)},AMBIENT`;
  const received = new Date(Date.now() - 60_000).toISOString();
  const csv = async (supplierId: string, contents = file, changes: Record<string, unknown> = {}, context = at) => importStock(context, parseCsvImportRequest({ action: "preview", expectedLocationId: context.locationId, csv: contents, mapping: detectCsvMapping(readStockCsv(contents).headers), ...changes,
    defaults: { supplierId, expectedDeliveryId: "", receivedAt: received, storageLocationId: context === at || context === staffAt ? dry : "", quarantineStorageLocationId: "", packagingCondition: "INTACT", dateFormat: "ISO", ...(changes.defaults as object) } }));
  const previewed = async (...input: Parameters<typeof csv>) => { const answer = await csv(...input); assert.ok("preview" in answer); return answer.preview; };
  await assert.rejects(csv(""), /Choose the supplier/); await assert.rejects(csv(spare.id), status(404)); await assert.rejects(csv(fresh.id, file, {}, strangerAt), status(404));
  assert.deepEqual((await supplierOptions(staffAt)).items.map((item) => item.name), ["Double Click Dairy", "Fresh Foods"], "archived suppliers are not offered"); assert.equal((await supplierOptions(strangerAt)).items.length, 0);
  assert.equal(await db.supplier.count({ where: scope }), 3, "nothing was added again");
  await assert.rejects(update(spare.id, 2, { action: "RESTORE" }), /already a supplier/); assert.equal((await update(spare.id, 2, { action: "RESTORE", confirmSimilar: true })).archived, false);
  await update(fresh.id, 2, { action: "ARCHIVE" }); assert.equal((await getSupplier(at, fresh.id)).total, 3, "an archived supplier keeps its deliveries"); await update(fresh.id, 3, { action: "RESTORE", confirmSimilar: true });
  // The supplier is the one a person chose. The file's own name only raises a question.
  const named = (first: string, second = first) => `product_name,tracking_mode,unit,quantity,batch_number,best_before,storage_type,supplier,supplier_account\nImported beans ${run},BULK,KG,5,CSV-1,${day(30)},AMBIENT,${first},\nImported peas ${run},BULK,KG,5,CSV-2,${day(30)},AMBIENT,${second},ZZ-9`;
  const same = await previewed(fresh.id, named("FRESH FOODS LTD.")), other = await previewed(fresh.id, named("Sample Wholesale Foods")), mixed = await previewed(fresh.id, named("Fresh Foods", "Sample Wholesale Foods"));
  assert.ok(same.reviewToken && !same.warnings.some((text) => /you chose/.test(text))); assert.deepEqual(same.items.map((item) => item.supplier), ["Fresh Foods", "Fresh Foods"]);
  assert.ok(other.reviewToken && other.warnings.includes("The file says “Sample Wholesale Foods”, but you chose Fresh Foods. Check this is the right supplier.")); assert.equal(other.items[0].supplier, "Fresh Foods");
  assert.equal(mixed.reviewToken, undefined); assert.match(mixed.errors[0].message, /more than one supplier: Fresh Foods, Sample Wholesale Foods/);
  assert.equal(await db.supplier.count({ where: scope }), 3, "a file never adds a supplier");
  pass("a CSV is saved under the supplier chosen from the list; a different name in the file is pointed out, and nothing is created");
  pass("archived suppliers leave the delivery form, keep their history and are never recreated by a form or a CSV");

  // --- Expected deliveries: planned by managers, closed by the delivery itself ---
  const soon = (minutes: number) => new Date(Math.ceil(Date.now() / 60_000) * 60_000 + minutes * 60_000).toISOString();
  const plan1 = { expectedLocationId: kitchen.id, requestKey: randomUUID(), supplierId: fresh.id, expectedAt: soon(60) };
  const planned = (changes: Record<string, unknown> = {}, context = at) => addExpected(context, parseNewExpected({ ...plan1, requestKey: randomUUID(), expectedLocationId: context.locationId, ...changes }));
  const first = await addExpected(at, parseNewExpected(plan1));
  assert.deepEqual(await addExpected(at, parseNewExpected(plan1)), first, "a retry adds nothing"); await assert.rejects(planned({ requestKey: plan1.requestKey, expectedAt: soon(90) }), status(409));
  await assert.rejects(planned(), /already expected at that time/); await assert.rejects(planned({ expectedAt: soon(-60) }), /already passed/); await assert.rejects(planned({ expectedAt: soon(600 * 1440) }), /within the next year/);
  await assert.rejects(planned({}, staffAt), status(403)); await assert.rejects(planned({}, strangerAt), status(404));
  const later = await planned({ expectedAt: soon(1500) }), third = await planned({ expectedAt: soon(3000) }), fourth = await planned({ expectedAt: soon(4500) });
  assert.deepEqual((await listExpected(staffAt)).map(({ id }) => id), [first.id, later.id, third.id, fourth.id], "staff see what is coming, soonest first");
  assert.equal((await listExpected(atSecond)).length, 0); assert.equal((await listExpected(strangerAt)).length, 0); assert.equal((await listExpected(at, spare.id)).length, 0);
  const patch = (id: string, revision: number, body: Record<string, unknown>, context = at) => updateExpected(context, id, parseExpectedUpdate({ expectedLocationId: context.locationId, expectedRevision: revision, ...body }));
  const move = { action: "EDIT", supplierId: fresh.id, expectedAt: soon(1600) };
  assert.equal((await patch(later.id, 1, move)).revision, 2); assert.equal((await patch(later.id, 1, move)).revision, 2, "a retry writes nothing"); await assert.rejects(patch(later.id, 1, { ...move, expectedAt: soon(1700) }), status(409));
  for (const [context, code] of [[staffAt, 403], [strangerAt, 404], [atSecond, 404]] as const) await assert.rejects(patch(later.id, 2, { action: "CANCEL" }, context), status(code));
  pass("managers plan and change deliveries for their own restaurant; staff only see them; retries and stale edits are safe");

  const movements = () => db.stockMovement.count({ where: scope }), before = await movements();
  const sack = line(flour.id);
  const arrive = (expectedDeliveryId: string, supplierId = fresh.id, context = at, key = randomUUID()) => registerStock(context, parseRegistration({ expectedLocationId: context.locationId, supplier: { id: supplierId }, receivedAt: received, invoiceReference: `ARR-${run}`, notes: null, batches: [sack], expectedDeliveryId }), key);
  await assert.rejects(arrive(first.id, spare.id), /already closed. Choose again/); await assert.rejects(registerStock(atSecond, parseRegistration({ expectedLocationId: second.id, supplier: { id: fresh.id }, receivedAt: received, invoiceReference: null, notes: null, batches: [line(flour.id, { storageLocationId: secondDry })], expectedDeliveryId: first.id }), randomUUID()), status(409));
  assert.equal(await movements(), before, "a wrong choice saves no stock");
  const arrivalKey = randomUUID(), arrived = await arrive(first.id, fresh.id, staffAt, arrivalKey); assert.equal((await arrive(first.id, fresh.id, staffAt, arrivalKey)).replayed, true); await assert.rejects(arrive(first.id), status(409));
  assert.deepEqual((await listExpected(at)).map(({ id }) => id), [later.id, third.id, fourth.id]);
  const saved = await db.expectedDelivery.findUniqueOrThrow({ where: { id: first.id } }); assert.equal(saved.status, "ARRIVED"); assert.equal(saved.receiptId, arrived.receiptId); assert.equal(saved.updatedBy, staff);
  assert.equal((await getSupplier(at, fresh.id)).deliveries.find((delivery) => delivery.id === arrived.receiptId)?.expectedAt, first.expectedAt);
  const arriving = await previewed(fresh.id, file, { defaults: { expectedDeliveryId: later.id } });
  const importing = { action: "import", deliveryChecked: true, reviewToken: arriving.reviewToken };
  await assert.rejects(csv(fresh.id, file, importing), status(409), "the choice is part of what was reviewed");
  const imported = await csv(fresh.id, file, { ...importing, defaults: { expectedDeliveryId: later.id } }); assert.ok("result" in imported);
  assert.equal((await db.expectedDelivery.findUniqueOrThrow({ where: { id: later.id } })).receiptId, imported.result.receiptId); assert.equal((await db.stockReceipt.findUniqueOrThrow({ where: { id: imported.result.receiptId } })).supplierId, fresh.id);
  const again = await csv(spare.id, file), staffAgain = await csv(spare.id, file, {}, staffAt); assert.ok("result" in again && "result" in staffAgain); assert.equal(again.result.replayed, true); assert.equal(again.result.receiptId, imported.result.receiptId);
  assert.equal(again.result.original?.supplier.id, fresh.id, "the same file sent for another supplier says whose delivery it is"); assert.equal(staffAgain.result.original, undefined);
  const settled = await movements(); await patch(third.id, 1, { action: "ARRIVED" }); await patch(third.id, 1, { action: "ARRIVED" }); await patch(fourth.id, 1, { action: "CANCEL" }); await assert.rejects(patch(fourth.id, 2, move), /already removed/);
  assert.equal(await movements(), settled, "closing one by hand adds no stock"); assert.equal((await listExpected(at)).length, 0);
  await assert.rejects(db.expectedDelivery.update({ where: { id: fourth.id }, data: { receiptId: arrived.receiptId } })); await assert.rejects(db.expectedDelivery.update({ where: { id: third.id }, data: { receiptId: arrived.receiptId } }), "one delivery fulfils one plan");
  await update(spare.id, 3, { action: "ARCHIVE" }); await assert.rejects(planned({ supplierId: spare.id }), /is archived/); await update(spare.id, 4, { action: "RESTORE", confirmSimilar: true });
  pass("a delivery or CSV closes the expected delivery it was chosen for, once, with the stock or not at all");

  // --- A change report holds every product, everywhere, or nothing ---
  const label = { contains: ["MILK"], mayContain: [], details: null };
  const batchOf = async (productId: string) => (await getProductAllergens(at, productId)).batches.map((batch) => batch.id);
  const [pestoBatch] = (await db.inventoryBatch.findMany({ where: { ...scope, restaurantLocationId: kitchen.id, productId: pesto.id, bulkAvailableQuantity: { gt: 0 } }, select: { id: true } })).map((batch) => batch.id);
  assert.ok((await batchOf(pesto.id)).includes(pestoBatch));
  await saveProductAllergens(at, pesto.id, parseAllergenInput({ expectedLocationId: kitchen.id, expectedRevision: 0, requestKey: randomUUID(), action: "VERIFY", ...label, evidence: "Read from the pack", wholeLabelRead: true, batches: [{ id: pestoBatch, match: "CURRENT" }] }));
  const plan = (await saveActionPlan(at, pestoBatch, { expectedLocationId: kitchen.id, expectedRevision: 0, requestKey: randomUUID(), kind: "REDISTRIBUTE", status: "PLANNED", quantity: "4000", dueAt: new Date(Date.now() + 10_800_000).toISOString(), notes: "Supplier test" })).plan;
  await createOffer(at, parseOfferInput({ expectedLocationId: kitchen.id, planId: plan.id, expectedRevision: plan.revision, requestKey: randomUUID(), quantity: "1000", mode: "DONATION", audience: "EVERYONE", priceMinor: 0, collectionStart: new Date(Date.now() + 600_000).toISOString(), collectionEnd: new Date(Date.now() + 3_600_000).toISOString(), notes: "" }));
  const offers = async () => (await listPublicOffers("INDIVIDUAL", { q: address.town, mode: "all", page: 1 })).items.length;
  assert.equal(await offers(), 1);
  const holds = () => db.productAllergenCheck.count({ where: { ...scope, status: "ON_HOLD" } });
  const report = (productIds: string[], changes: Record<string, unknown> = {}, context = at) => reportChange(context, fresh.id, parseChangeReport({ expectedLocationId: context.locationId, requestKey: randomUUID(), details: "New recipe has almonds", productIds, ...changes }));
  await assert.rejects(report([pesto.id, strangerProduct.id]), status(404)); assert.equal(await holds(), 0); assert.equal(await db.supplierChangeReport.count({ where: scope }), 0); assert.equal(await offers(), 1, "one bad product cancels the whole report");
  await assert.rejects(report([pesto.id], {}, staffAt), status(403)); await assert.rejects(report([strangerProduct.id], {}, strangerAt), status(404));
  const key = randomUUID(), sent = await report([pesto.id, rice.id], { requestKey: key });
  assert.equal(sent.products, 2); assert.equal(await offers(), 0, "live offers disappear at once");
  for (const [product, context] of [[pesto, at], [rice, at], [rice, atSecond]] as const) { const now = await getProductAllergens(context, product.id); assert.equal(now.current?.status, "ON_HOLD"); assert.equal(now.current?.evidence, "Fresh Foods reported: New recipe has almonds"); assert.ok(now.batches.every((batch) => batch.match === null)); }
  assert.equal((await getProductAllergens(at, flour.id)).current, null, "products left out are untouched");
  assert.deepEqual(await report([rice.id, pesto.id], { requestKey: key }), sent, "a retry replays"); assert.equal(await holds(), 2); await assert.rejects(report([rice.id], { requestKey: key }), status(409));
  await report([rice.id], { details: "And soya" }); assert.match((await getProductAllergens(at, rice.id)).current?.evidence ?? "", /And soya/, "a second report on held food is kept too");
  const after = await getSupplier(at, fresh.id);
  assert.deepEqual(after.reports.map((item) => [item.details, item.products.length]), [["And soya", 1], ["New recipe has almonds", 2]]); assert.equal(after.products.find((product) => product.id === pesto.id)?.check, "ON_HOLD");
  pass("a change report holds every product chosen at every restaurant, or none; retries add nothing");

  // --- The database keeps the record ---
  await assert.rejects(db.$executeRaw`UPDATE supplier_change_reports SET details = 'edited' WHERE organisation_id = ${org.id}::uuid`, /append-only/); await assert.rejects(db.$executeRaw`DELETE FROM supplier_change_report_products WHERE organisation_id = ${org.id}::uuid`, /append-only/);
  const check = await db.productAllergenCheck.findFirstOrThrow({ where: { ...scope, productId: pesto.id } });
  await assert.rejects(db.supplierChangeReportProduct.create({ data: { ...scope, reportId: sent.id, productId: flour.id, checkId: check.id } }), "a report can't point at another product's check");
  await assert.rejects(db.supplier.update({ where: { id: fresh.id }, data: { revision: 0 } }), /supplier_revision/);
  pass("database checks: reports are append-only and tied to their own products");
} finally {
  // Report history is append-only, so the synthetic organisations stay.
  await db.$disconnect();
}
