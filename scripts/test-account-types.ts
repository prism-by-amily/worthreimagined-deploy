import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/db";
import { parseAllergenInput } from "@/lib/allergens/allergens";
import { getProductAllergens, saveProductAllergens } from "@/lib/allergens/service";
import { locationContext, type InventoryContext } from "@/lib/inventory/context";
import { Decimal } from "@/lib/inventory/quantities";
import { getActionPlan, saveActionPlan } from "@/lib/expiry/action-plans";
import { parseAccountSetup, parseAddress } from "@/lib/accounts/input";
import { setUpAccount, updateCollectionAddress } from "@/lib/accounts/profile";
import { claimOrganisationAccount } from "@/lib/accounts/guard";
import { parseOfferInput } from "@/lib/redistribution/offers";
import { cancelOffer, createOffer } from "@/lib/redistribution/service";
import { listPublicOffers } from "@/lib/redistribution/public";

if (process.env.WORTH_ACCOUNT_TEST_BRANCH !== "br-cold-star-bjor2qkc" || !new URL(process.env.DATABASE_URL!).hostname.startsWith("ep-curly-cherry-bje2gs7w")) throw new Error("Only run this test on the isolated synthetic branch.");
const db = getDb();
/** Offers need a checked label, so this batch's is read first. */
async function checkLabel(context: InventoryContext, productId: string, batchId: string) {
  const { revision } = await getProductAllergens(context, productId);
  await saveProductAllergens(context, productId, parseAllergenInput({ action: "VERIFY", expectedLocationId: context.locationId, expectedRevision: revision, requestKey: randomUUID(), contains: ["MILK"], mayContain: [], details: null, evidence: "Synthetic label", wholeLabelRead: true, batches: [{ id: batchId, match: "CURRENT" }] }));
}
const run = randomUUID().slice(0, 8);
const ids = { charity: `test-charity-${run}`, individual: `test-individual-${run}`, organisation: `test-organisation-${run}` };
const search = { q: "", mode: "all" as const, page: 1 };
const created: { offers: string[]; organisationIds: string[]; locationIds: string[] } = { offers: [], organisationIds: [], locationIds: [] };
let restoreAddress: (() => Promise<unknown>) | null = null;
let owner: { userId: string } | null = null;
let context: Awaited<ReturnType<typeof locationContext>> | null = null;

try {
  // --- Recipients: set-up, idempotency and the one-way account type ---
  const charitySetup = parseAccountSetup({ kind: "RECIPIENT", recipientType: "CHARITY", charityName: "Synthetic Food Aid", charityNumber: "1234567" });
  assert.deepEqual(await setUpAccount(ids.charity, charitySetup), { kind: "RECIPIENT" });
  assert.deepEqual(await setUpAccount(ids.charity, charitySetup), { kind: "RECIPIENT" }, "retrying the same set-up is harmless");
  await assert.rejects(setUpAccount(ids.charity, parseAccountSetup({ kind: "RECIPIENT", recipientType: "INDIVIDUAL" })), /already set up/);
  await assert.rejects(setUpAccount(ids.charity, parseAccountSetup({ kind: "ORGANISATION", organisationName: "Sneaky Ltd", restaurantName: "Sneaky", addressLine1: "1 Test Street", town: "Leeds", postcode: "LS1 6DT" })), /can’t run an organisation/);
  await setUpAccount(ids.individual, parseAccountSetup({ kind: "RECIPIENT", recipientType: "INDIVIDUAL" }));

  // Database backstops, independent of the application code.
  await assert.rejects(db.accountProfile.update({ where: { userId: ids.charity }, data: { kind: "ORGANISATION", recipientType: null, charityName: null, charityNumber: null } }), /account kind cannot change/);
  await assert.rejects(db.accountProfile.update({ where: { userId: ids.charity }, data: { charityName: null } }), /account_profile_shape/);
  await assert.rejects(db.$transaction((tx) => claimOrganisationAccount(ids.charity, tx)), /can’t run an organisation/);

  // --- Organisations: one transaction creates the profile, organisation, membership and restaurant ---
  const organisationSetup = parseAccountSetup({ kind: "ORGANISATION", organisationName: `Synthetic Kitchen ${run}`, restaurantName: "Synthetic Kitchen Leeds", addressLine1: "2 Test Street", town: "Leeds", postcode: "ls1 6dt", collectionPhone: "0113 496 0000" });
  const first = await setUpAccount(ids.organisation, organisationSetup);
  assert.equal(first.kind, "ORGANISATION");
  if (first.kind !== "ORGANISATION") throw new Error("unreachable");
  created.organisationIds.push(first.organisationId); created.locationIds.push(first.locationId);
  const again = await setUpAccount(ids.organisation, organisationSetup);
  assert.deepEqual(again, first, "a retried set-up reuses the same organisation and restaurant");
  const location = await db.restaurantLocation.findUniqueOrThrow({ where: { id: first.locationId } });
  assert.equal(location.postcode, "LS1 6DT"); assert.equal(location.town, "Leeds");
  assert.equal((await db.membership.findUniqueOrThrow({ where: { organisationId_userId: { organisationId: first.organisationId, userId: ids.organisation } } })).role, "OWNER");
  await assert.rejects(setUpAccount(ids.organisation, parseAccountSetup({ kind: "RECIPIENT", recipientType: "INDIVIDUAL" })), /already set up for an organisation/);
  // Recipients can never join an organisation, whatever writes the row.
  await assert.rejects(db.membership.create({ data: { organisationId: first.organisationId, userId: ids.individual, role: "MEMBER" } }), /recipient accounts cannot join organisations/);
  // Organisation members can't become recipients.
  const member = `test-member-${run}`;
  await db.membership.create({ data: { organisationId: first.organisationId, userId: member, role: "MEMBER" } });
  await assert.rejects(setUpAccount(member, parseAccountSetup({ kind: "RECIPIENT", recipientType: "INDIVIDUAL" })), /already belongs to an organisation/);
  await assert.rejects(db.accountProfile.create({ data: { userId: member, kind: "RECIPIENT", recipientType: "INDIVIDUAL" } }), /organisation members cannot become recipient/);
  // An address is complete or absent.
  await assert.rejects(db.restaurantLocation.update({ where: { id: first.locationId }, data: { town: null } }), /restaurant_location_address_complete/);

  // --- Existing synthetic stock: offers for each audience ---
  const batches = await db.inventoryBatch.findMany({ take: 100, where: { trackingMode: "PACKAGED", printedDeadlineAt: { gt: new Date(Date.now() + 21_600_000) }, dateType: { in: ["USE_BY", "BEST_BEFORE"] }, containers: { some: { disposition: "ACCEPTED", state: "SEALED", remainingQuantity: { gt: 0 } } }, OR: [{ expiryAction: null }, { expiryAction: { offers: { none: { status: "AVAILABLE", deletedAt: null, collectionEnd: { gt: new Date() } } } } }] }, select: { id: true, productId: true, internalCode: true, organisationId: true, restaurantLocationId: true, quantityPerContainer: true, containers: { where: { disposition: "ACCEPTED", state: "SEALED", remainingQuantity: { gt: 0 } }, select: { remainingQuantity: true } } } });
  const batch = batches.find((item) => item.quantityPerContainer && item.containers.reduce((sum, container) => sum.plus(container.remainingQuantity), new Decimal(0)).gte(item.quantityPerContainer.mul(3)));
  assert(batch, "Need a batch with three unopened containers.");
  owner = await db.membership.findFirstOrThrow({ where: { organisationId: batch.organisationId, role: { in: ["OWNER", "ADMIN"] } }, select: { userId: true } });
  context = await locationContext(owner.userId, batch.restaurantLocationId);
  const total = batch.containers.reduce((sum, item) => sum.plus(item.remainingQuantity), new Decimal(0));
  const capacity = batch.quantityPerContainer!;
  assert(total.gte(capacity.mul(3)), "Need three unopened containers.");
  const previous = (await getActionPlan(context, batch.id)).plan;
  const dueAt = new Date(Date.now() + 10_800_000).toISOString();
  await checkLabel(context, batch.productId, batch.id);
  const { plan } = await saveActionPlan(context, batch.id, { expectedLocationId: context.locationId, expectedRevision: previous?.revision ?? 0, requestKey: randomUUID(), kind: "REDISTRIBUTE", status: "PLANNED", quantity: total.toFixed(), dueAt, notes: "Account types test." });
  const offerFor = async (audience: "EVERYONE" | "CHARITIES" | "INDIVIDUALS") => {
    const offer = await createOffer(context!, parseOfferInput({ expectedLocationId: context!.locationId, planId: plan.id, expectedRevision: plan.revision, requestKey: randomUUID(), quantity: capacity.toFixed(), mode: "DONATION", audience, priceMinor: 0, collectionStart: new Date(Date.now() + 600_000).toISOString(), collectionEnd: new Date(Date.now() + 3_600_000).toISOString(), notes: `For ${audience}` }));
    created.offers.push(offer.id); return offer.id;
  };
  const everyone = await offerFor("EVERYONE"), charities = await offerFor("CHARITIES"), individuals = await offerFor("INDIVIDUALS");
  const seen = async (type: "CHARITY" | "INDIVIDUAL", q = "") => (await listPublicOffers(type, { ...search, q })).items.map((item) => item.id).filter((id) => created.offers.includes(id)).sort();

  // Without a collection address the restaurant's offers stay hidden.
  const original = await db.restaurantLocation.findUniqueOrThrow({ where: { id: context.locationId }, select: { addressLine1: true, addressLine2: true, town: true, postcode: true, collectionPhone: true } });
  restoreAddress = () => db.restaurantLocation.update({ where: { id: context!.locationId }, data: original });
  await db.restaurantLocation.update({ where: { id: context.locationId }, data: { addressLine1: null, addressLine2: null, town: null, postcode: null, collectionPhone: null } });
  assert.deepEqual(await seen("CHARITY"), []);

  // Only owners/admins set it; others get a not-found, recipients included.
  await assert.rejects(updateCollectionAddress(ids.individual, context.locationId, parseAddress({ addressLine1: "3 Test Street", town: "York", postcode: "YO1 7HH" })), /not found/);
  await updateCollectionAddress(owner.userId, context.locationId, parseAddress({ addressLine1: "3 Test Street", town: "Synthtown", postcode: "YO1 7HH" }));

  assert.deepEqual(await seen("CHARITY"), [everyone, charities].sort(), "charities see Everyone and Charities-only offers");
  assert.deepEqual(await seen("INDIVIDUAL"), [everyone, individuals].sort(), "individuals see Everyone and Individuals-only offers");
  assert.deepEqual(await seen("CHARITY", "synthtown"), [everyone, charities].sort(), "search covers the town");
  assert.deepEqual(await seen("CHARITY", "%' OR 1=1 --"), []);
  const shown = (await listPublicOffers("CHARITY", { ...search, q: "Synthtown" })).items.find((item) => item.id === everyone)!;
  assert.equal(shown.restaurant.postcode, "YO1 7HH");
  const json = JSON.stringify(shown);
  for (const secret of [batch.internalCode, batch.id, plan.id, context.organisationId, context.locationId, owner.userId]) assert(!json.includes(secret), `public offers must not expose ${secret}`);

  // Cancelled and expired offers disappear; so does everything when the plan stops being live.
  await cancelOffer(context, charities);
  assert.deepEqual(await seen("CHARITY"), [everyone]);
  await db.redistributionOffer.update({ where: { id: individuals }, data: { collectionStart: new Date(Date.now() - 7_200_000), collectionEnd: new Date(Date.now() - 3_600_000) } });
  assert.deepEqual(await seen("INDIVIDUAL"), [everyone]);
  await saveActionPlan(context, batch.id, { expectedLocationId: context.locationId, expectedRevision: plan.revision, requestKey: randomUUID(), kind: "REDISTRIBUTE", status: "CANCELLED", quantity: total.toFixed(), dueAt, notes: "Account types test: plan cancelled." });
  assert.deepEqual(await seen("CHARITY"), [], "offers needing review are never shown to recipients");
  console.log("Account types integration checks passed.");
} finally {
  if (context) for (const id of created.offers) await cancelOffer(context, id).catch(() => {});
  if (restoreAddress) await restoreAddress().catch(() => {});
  await db.membership.deleteMany({ where: { userId: { in: [ids.organisation, `test-member-${run}`] } } }).catch(() => {});
  for (const id of created.locationIds) await db.restaurantLocation.delete({ where: { id } }).catch(() => {});
  for (const id of created.organisationIds) await db.organisation.delete({ where: { id } }).catch(() => {});
  await db.accountProfile.deleteMany({ where: { userId: { in: Object.values(ids) } } }).catch(() => {});
  await db.$disconnect();
}
