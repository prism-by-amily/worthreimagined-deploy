// Allergen checks on the isolated synthetic branch: nothing is offered until a
// manager has read the label, and changed allergens reach every batch and offer.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/db";
import { parseAllergenInput, type AllergenSearch } from "@/lib/allergens/allergens";
import { getProductAllergens, listProductAllergens, saveProductAllergens } from "@/lib/allergens/service";
import { saveActionPlan } from "@/lib/expiry/action-plans";
import { searchProducts } from "@/lib/inventory/catalogue";
import { locationContext, type InventoryContext } from "@/lib/inventory/context";
import { registerStock } from "@/lib/inventory/register-stock";
import { parseRegistration } from "@/lib/inventory/validation";
import { notifications } from "@/lib/notifications/service";
import { parseOfferInput } from "@/lib/redistribution/offers";
import { listPublicOffers } from "@/lib/redistribution/public";
import { createOffer, deleteOffer, listCandidates, listOffers, restoreOffer } from "@/lib/redistribution/service";

if (process.env.WORTH_ACCOUNT_TEST_BRANCH !== "br-cold-star-bjor2qkc" || !new URL(process.env.DATABASE_URL!).hostname.startsWith("ep-curly-cherry-bje2gs7w")) throw new Error("Only run this test on the isolated synthetic branch.");
const db = getDb();
const run = randomUUID().slice(0, 8), owner = `allergen-owner-${run}`, staff = `allergen-staff-${run}`;
const pass = (step: string) => console.log(`PASS ${step}`);
const status = (expected: number) => (error: { status: number }) => { assert.equal(error.status, expected); return true; };
const organisation = (name: string, userId: string) => db.organisation.create({ data: { name: `${name} synthetic ${run}`, slug: `${name.toLowerCase()}-${run}`, memberships: { create: { userId, role: "OWNER" } } } });

try {
  const org = await organisation("Allergens", owner), scope = { organisationId: org.id };
  await db.accountProfile.create({ data: { userId: owner, kind: "ORGANISATION" } });
  const address = { addressLine1: "4 Test Street", town: `Allerton-${run}`, postcode: "LS1 6DT" };
  const [kitchen, second] = await Promise.all(["Allergen test kitchen", "Allergen test second kitchen"].map((name) => db.restaurantLocation.create({ data: { ...scope, name, ...address } })));
  const stores = new Map(await Promise.all([kitchen, second].map(async (location) => [location.id, (await db.storageLocation.create({ data: { ...scope, restaurantLocationId: location.id, name: "Dry store", type: "AMBIENT" } })).id] as const)));
  await db.membership.create({ data: { ...scope, userId: staff, role: "MEMBER" } });
  await db.locationMembership.create({ data: { ...scope, userId: staff, restaurantLocationId: kitchen.id, role: "STAFF" } });
  const supplier = await db.supplier.create({ data: { ...scope, name: "Allergen test supplier", normalisedName: `allergen test supplier ${run}`, createdBy: owner } });
  const product = await db.product.create({ data: { ...scope, name: "Allergen test pesto", normalisedName: `allergen test pesto ${run}`, trackingMode: "BULK", unit: "KG", storageType: "AMBIENT", allergens: ["Milk", "Cashews"], createdBy: owner } });
  const at = await locationContext(owner, kitchen.id), atSecond = await locationContext(owner, second.id), staffAt = await locationContext(staff, kitchen.id);
  const day = (ahead: number) => new Date(Date.now() + ahead * 86_400_000).toISOString().slice(0, 10);
  const deliver = async (context: InventoryContext, lot: string, allergenCheckId?: string) => (await registerStock(context, parseRegistration({
    expectedLocationId: context.locationId, supplier: { id: supplier.id }, receivedAt: new Date(Date.now() - 3_600_000).toISOString(), invoiceReference: `ALLERGEN-${randomUUID()}`, notes: "Synthetic",
    batches: [{ product: { id: product.id }, trackingMode: "BULK", unit: "KG", manufacturerBatchNumber: `${lot}-${run}`, quantityQuality: "VERIFIED", receivedQuantity: "10", acceptedQuantity: "10", rejectedQuantity: "0", quarantinedQuantity: "0", dateType: "BEST_BEFORE", printedExpiryDate: day(20), storageLocationId: stores.get(context.locationId), packagingCondition: "INTACT", ...(allergenCheckId ? { allergenCheckId } : {}) }],
  }), randomUUID())).batchIds[0];
  const label = { contains: ["MILK", "NUTS"], mayContain: ["PEANUTS"], details: "cashews" };
  const save = (context: InventoryContext, revision: number, body: Record<string, unknown>) => saveProductAllergens(context, product.id, parseAllergenInput({ expectedLocationId: context.locationId, expectedRevision: revision, requestKey: randomUUID(), ...body }));
  const verify = (context: InventoryContext, revision: number, batches: { id: string; match: string | null }[] = [], changes: Record<string, unknown> = {}) => save(context, revision, { action: "VERIFY", ...label, evidence: "Read from the pack", wholeLabelRead: true, batches, ...changes });
  const plan = async (batchId: string) => (await saveActionPlan(at, batchId, { expectedLocationId: kitchen.id, expectedRevision: 0, requestKey: randomUUID(), kind: "REDISTRIBUTE", status: "PLANNED", quantity: "4000", dueAt: new Date(Date.now() + 10_800_000).toISOString(), notes: "Allergen test" })).plan;
  const offer = (planned: { id: string; revision: number }) => createOffer(at, parseOfferInput({ expectedLocationId: kitchen.id, planId: planned.id, expectedRevision: planned.revision, requestKey: randomUUID(), quantity: "1000", mode: "DONATION", audience: "EVERYONE", priceMinor: 0, collectionStart: new Date(Date.now() + 600_000).toISOString(), collectionEnd: new Date(Date.now() + 3_600_000).toISOString(), notes: "Allergen test" }));
  const publicOffers = async () => (await listPublicOffers("INDIVIDUAL", { q: address.town, mode: "all", page: 1 })).items;
  const offerStatus = async (id: string) => (await listOffers(at, { q: "", status: "all", mode: "all", page: 1 })).items.find((row) => row.id === id)?.status;
  const bell = async () => { const { items, missing } = await notifications(at); assert.deepEqual(missing, []); return items.find((item) => item.kind === "allergens"); };
  const matches = async (context = at) => Object.fromEntries((await getProductAllergens(context, product.id)).batches.map((batch) => [batch.id, batch.match]));

  // --- Unknown allergens can't be offered, and a plan for them reaches the bell ---
  const first = await deliver(at, "FIRST"), waiting = await deliver(at, "WAITING"), elsewhere = await deliver(atSecond, "ELSEWHERE");
  const before = await getProductAllergens(at, product.id);
  assert.equal(before.revision, 0); assert.equal(before.current, null); assert.deepEqual(before.recorded, ["Milk", "Cashews"], "older text is shown only as a reference");
  assert.deepEqual(before.batches.map((batch) => batch.id).sort(), [first, waiting].sort(), "only this restaurant's batches");
  const firstPlan = await plan(first);
  await assert.rejects(offer(firstPlan), /product’s allergens/);
  assert.match((await listCandidates(at, "", 1, firstPlan.id)).items[0].blocked ?? "", /product’s allergens/);
  assert.equal((await bell())?.title, "Check the allergens in Allergen test pesto");
  pass("unchecked food can't be offered, whatever the old text says, and the bell says why");

  // --- Checking the label: only the batches a person looked at ---
  await assert.rejects(save(at, 0, { action: "BATCHES", batches: [{ id: first, match: "CURRENT" }] }), /Check the product’s label before/);
  const key = randomUUID(), checked = await verify(at, 0, [{ id: first, match: "CURRENT" }], { requestKey: key });
  assert.equal(checked.revision, 1); assert.deepEqual(checked.current?.label, label); assert.equal(checked.recorded, null);
  assert.deepEqual(await matches(), { [first]: "CURRENT", [waiting]: null }); assert.deepEqual(await matches(atSecond), { [elsewhere]: null });
  assert.equal((await verify(at, 0, [{ id: first, match: "CURRENT" }], { requestKey: key })).revision, 1, "a retry replays");
  await assert.rejects(verify(at, 0, [], { requestKey: key }), status(409)); await assert.rejects(verify(at, 0), status(409));
  const firstOffer = await offer(firstPlan), shown = (await publicOffers()).find((item) => item.id === firstOffer.id);
  assert.deepEqual(shown?.allergens, label, "recipients see what the label says"); assert.equal(await bell(), undefined, "checked food leaves the bell");
  await assert.rejects(offer(await plan(waiting)), /batch’s label/, "the product is checked but nobody has read this batch");
  assert.equal((await bell())?.title, "Check the allergens in Allergen test pesto");
  pass("a check covers only the batches whose labels were read; recipients see its allergens; retries and stale saves are safe");

  // --- The same label again leaves other batches alone; confirming and withdrawing one batch ---
  await verify(atSecond, 1, [{ id: elsewhere, match: "CURRENT" }]);
  assert.deepEqual(await matches(), { [first]: "CURRENT", [waiting]: null }, "re-reading an unchanged label undoes nothing");
  await save(at, 2, { action: "BATCHES", batches: [{ id: waiting, match: "CURRENT" }] });
  const rows = await db.batchAllergenCheck.count({ where: scope });
  await save(at, 2, { action: "BATCHES", batches: [{ id: waiting, match: "CURRENT" }] });
  assert.equal(await db.batchAllergenCheck.count({ where: scope }), rows, "saving the same answer writes nothing");
  await save(at, 2, { action: "BATCHES", batches: [{ id: waiting, match: null }] }); assert.equal((await matches())[waiting], null);
  await assert.rejects(save(at, 2, { action: "BATCHES", batches: [{ id: elsewhere, match: "CURRENT" }] }), status(404), "another restaurant's batch");
  pass("unchanged labels keep existing confirmations; batches are confirmed and withdrawn one at a time, at this restaurant only");

  // --- New deliveries are never assumed to match ---
  const checkId = async () => {
    const found = (await searchProducts(at, new Request("http://localhost/api/products?q=allergen%20test%20pesto"))).items.find((item) => item.id === product.id)?.allergenCheck;
    return found?.status === "VERIFIED" ? found.checkId : null;
  };
  const currentId = (await checkId())!, unread = await deliver(at, "UNREAD"), read = await deliver(staffAt, "READ", currentId);
  assert.equal((await matches())[unread], null); assert.equal((await matches())[read], "CURRENT");
  await assert.rejects(deliver(at, "STALE", (await db.productAllergenCheck.findFirstOrThrow({ where: { ...scope, revision: 1 } })).id), /changed/);
  assert.equal(await db.inventoryBatch.count({ where: { ...scope, manufacturerBatchNumber: `STALE-${run}` } }), 0, "a refused delivery saves nothing");
  pass("a delivery is confirmed only when someone compared its label with the current check");

  // --- A hold stops everything at every restaurant ---
  const held = await save(at, 2, { action: "HOLD", evidence: "Supplier changed the nuts" });
  assert.equal(held.current?.status, "ON_HOLD"); assert.equal(held.current?.label, null);
  assert.equal((await publicOffers()).length, 0, "live offers disappear at once"); assert.equal(await offerStatus(firstOffer.id), "NEEDS_REVIEW");
  await deleteOffer(at, firstOffer.id); await assert.rejects(restoreOffer(at, firstOffer.id), /on hold/, "a deleted offer can't come back while its food is on hold");
  await assert.rejects(offer(firstPlan), /on hold/); assert.deepEqual(Object.values(await matches(atSecond)), [null]); assert.equal(await checkId(), null, "deliveries can't be matched to a held product");
  await assert.rejects(save(at, 3, { action: "BATCHES", batches: [{ id: first, match: "CURRENT" }] }), status(409));
  pass("a hold hides live offers from recipients and un-confirms every batch, in every restaurant");

  // --- Changed allergens: old stock can only match the old label, never the new one by default ---
  const changed = { contains: ["MILK", "NUTS", "EGGS"], details: "almonds" };
  const after = await verify(at, 3, [{ id: unread, match: "CURRENT" }], changed);
  assert.equal(after.earlier.length, 1); assert.deepEqual(after.earlier[0].label, label);
  assert.deepEqual(await matches(), { [first]: null, [waiting]: null, [read]: null, [unread]: "CURRENT" });
  assert.equal((await publicOffers()).length, 0, "a new check doesn't bring old stock back"); await assert.rejects(offer(firstPlan), /batch’s label/);
  await save(at, 4, { action: "BATCHES", batches: [{ id: first, match: after.earlier[0].id }] });
  await restoreOffer(at, firstOffer.id);
  assert.deepEqual((await publicOffers()).find((item) => item.id === firstOffer.id)?.allergens, label, "old stock is described by its own label, not the new one");
  await verify(at, 4, [], { ...changed, mayContain: [] });
  assert.equal((await publicOffers()).length, 0, "any change, even to “may contain”, asks for every batch again");
  pass("changed allergens never carry over: each batch is matched again, and old stock keeps its own label");

  // --- Who can do this ---
  const next = await getProductAllergens(at, product.id);
  await assert.rejects(verify(staffAt, next.revision), status(403));
  const stranger = `allergen-stranger-${run}`, otherOrg = await organisation("Stranger", stranger);
  const strangerAt = await locationContext(stranger, (await db.restaurantLocation.create({ data: { organisationId: otherOrg.id, name: "Stranger kitchen" } })).id);
  await assert.rejects(getProductAllergens(strangerAt, product.id), status(404)); await assert.rejects(verify(strangerAt, next.revision), status(404));
  const list = (search: Partial<AllergenSearch>, context = at) => listProductAllergens(context, { q: "", view: "all", page: 1, ...search });
  assert.equal((await list({}, strangerAt)).total, 0); assert.equal((await list({ q: "%' OR 1=1 --" })).total, 0);
  const listed = await list({ view: "check" }); assert.deepEqual(listed.items.map((item) => [item.id, item.batches, item.waiting]), [[product.id, 4, 4]]); assert.deepEqual(listed.counts, { HOLD: 0, CHECK: 1, CHECKED: 0, LATER: 0 });
  pass("staff can't check allergens; other organisations see nothing");

  // --- The database refuses shortcuts, whatever the app does ---
  const last = await db.productAllergenCheck.findFirstOrThrow({ where: scope, orderBy: { revision: "desc" } });
  const raw = (data: object) => db.productAllergenCheck.create({ data: { ...scope, restaurantLocationId: kitchen.id, productId: product.id, revision: last.revision + 1, detailsRevision: last.detailsRevision + 1, status: "VERIFIED", contains: ["MILK"], mayContain: [], evidence: "Direct write", requestKey: randomUUID(), payloadHash: "0".repeat(64), recordedBy: owner, ...data } });
  await assert.rejects(raw({ contains: ["DAIRY"] }), /allergen_check_known/); await assert.rejects(raw({ mayContain: ["MILK"] }), /allergen_check_known/);
  await assert.rejects(raw({ contains: ["GLUTEN"] }), /allergen_check_named/); await assert.rejects(raw({ status: "ON_HOLD" }), /allergen_check_hold/); await assert.rejects(raw({ evidence: " " }), /allergen_check_evidence/);
  await assert.rejects(db.$executeRaw`UPDATE product_allergen_checks SET evidence = 'edited' WHERE organisation_id = ${org.id}::uuid`, /append-only/);
  await assert.rejects(db.$executeRaw`DELETE FROM batch_allergen_checks WHERE organisation_id = ${org.id}::uuid`, /append-only/);
  await assert.rejects(db.batchAllergenCheck.create({ data: { ...scope, restaurantLocationId: kitchen.id, batchId: first, productId: product.id, checkId: last.id, detailsRevision: last.detailsRevision - 1, recordedBy: owner } }), /current allergen check/);
  pass("database checks: known allergens only, named cereals and nuts, empty holds, append-only history, no out-of-date matches");
} finally {
  // Check history is append-only, so the synthetic organisations stay.
  await db.$disconnect();
}
