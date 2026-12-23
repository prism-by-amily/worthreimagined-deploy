// Restaurant roles on the isolated synthetic branch: who can add whom, what
// staff can reach, blind counts and the team history. Creates two throwaway
// Neon Auth logins (example.com addresses) through the real sign-up.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/db";
import { locationContext, requireArea, type InventoryContext } from "@/lib/inventory/context";
import { registerStock } from "@/lib/inventory/register-stock";
import type { BatchInput } from "@/lib/inventory/types";
import { parseRegistration } from "@/lib/inventory/validation";
import { addTeamMember, changeTeamRole, listTeam, passwordChanged, removeTeamMember } from "@/lib/accounts/team";
import { parseNewMember } from "@/lib/accounts/team-input";
import { parseCreate, parseMovement, parseReconciliation } from "@/lib/stock/domain";
import { notifications } from "@/lib/notifications/service";
import { recordMovement } from "@/lib/stock/movements";
import { changeReconciliation, createReconciliation, getReconciliation } from "@/lib/stock/reconciliations";
import { balances, movementHistory, stockOptions } from "@/lib/stock/queries";

if (process.env.WORTH_ACCOUNT_TEST_BRANCH !== "br-cold-star-bjor2qkc" || !new URL(process.env.DATABASE_URL!).hostname.startsWith("ep-curly-cherry-bje2gs7w")) throw new Error("Only run this test on the isolated synthetic branch.");
const db = getDb();
const run = randomUUID().slice(0, 8), origin = "http://localhost:3230";
const owner = `team-owner-${run}`;
const pass = (step: string) => console.log(`PASS ${step}`);

const org = await db.organisation.create({ data: { name: `Team roles synthetic ${run}`, slug: `team-roles-${run}`, memberships: { create: { userId: owner, role: "OWNER" } } } });
await db.accountProfile.create({ data: { userId: owner, kind: "ORGANISATION" } });
try {
  const [kitchen, other] = await Promise.all(["Team test kitchen", "Team test other kitchen"].map(name => db.restaurantLocation.create({ data: { organisationId: org.id, name } })));
  const storage = await db.storageLocation.create({ data: { organisationId: org.id, restaurantLocationId: kitchen.id, name: "Dry store", type: "AMBIENT" } });
  const product = await db.product.create({ data: { organisationId: org.id, name: "Team test rice", normalisedName: `team test rice ${run}`, trackingMode: "BULK", unit: "KG", storageType: "AMBIENT", createdBy: owner } });
  const supplier = await db.supplier.create({ data: { organisationId: org.id, name: "Team test supplier", normalisedName: `team test supplier ${run}`, createdBy: owner } });
  const ownerAt = await locationContext(owner, kitchen.id);
  const member = (email: string, role: "MANAGER" | "STAFF", location = kitchen.id) => parseNewMember({ expectedLocationId: location, name: role === "MANAGER" ? "Synthetic Manager" : "Synthetic Staff", email, password: `Temporary-${randomUUID()}`, role });

  // --- Owner adds a manager: a real login, flagged for a password change, one history row ---
  const managerEmail = `team-manager-${run}@example.com`, staffEmail = `team-staff-${run}@example.com`;
  const addManager = member(managerEmail, "MANAGER");
  const manager = await addTeamMember(ownerAt, addManager, origin);
  assert.equal(manager.created, true);
  assert.deepEqual(await addTeamMember(ownerAt, addManager, origin), { userId: manager.userId, created: false, existing: true }, "the same request again changes nothing");
  assert.equal((await db.accountProfile.findUniqueOrThrow({ where: { userId: manager.userId } })).passwordChangeRequired, true);
  assert.equal((await db.membership.findUniqueOrThrow({ where: { organisationId_userId: { organisationId: org.id, userId: manager.userId } } })).role, "MEMBER");
  assert.equal(await db.teamEvent.count({ where: { organisationId: org.id, targetUserId: manager.userId, action: "ADDED" } }), 1);
  const [auth] = await db.$queryRaw<{ emailVerified: boolean }[]>`SELECT "emailVerified" FROM neon_auth."user" WHERE id::text = ${manager.userId}`;
  assert.equal(auth.emailVerified, false, "new logins still verify their email");
  pass("owner creates a manager login: temporary password flagged, organisation member, idempotent, recorded");

  // --- The manager runs this restaurant only, and adds staff but not managers ---
  const managerAt = await locationContext(manager.userId, kitchen.id);
  assert.equal(managerAt.access, "MANAGER"); assert.equal(managerAt.canManage, true);
  for (const area of ["dashboard", "analytics", "expiry", "redistribution", "team"] as const) requireArea(managerAt, area);
  await assert.rejects(locationContext(manager.userId, other.id), /not found/, "no access to restaurants they weren’t given");
  await assert.rejects(addTeamMember(managerAt, member(`team-manager2-${run}@example.com`, "MANAGER"), origin), /Only an owner or admin can add a manager/);
  assert.equal(await db.$queryRaw<{ n: number }[]>`SELECT count(*)::int n FROM neon_auth."user" WHERE email = ${`team-manager2-${run}@example.com`}`.then(rows => rows[0].n), 0, "a refused add creates no login");
  const staff = await addTeamMember(managerAt, member(staffEmail, "STAFF"), origin);
  assert.equal(staff.created, true);
  pass("managers add staff at their own restaurant only, never managers, and refused adds create no login");

  // --- Staff: counts, deliveries and waste; nothing else ---
  const staffAt = await locationContext(staff.userId, kitchen.id);
  assert.equal(staffAt.access, "STAFF"); assert.equal(staffAt.canManage, false);
  for (const area of ["counts", "deliveries", "waste"] as const) requireArea(staffAt, area);
  for (const area of ["dashboard", "inventory", "analytics", "expiry", "surplus", "redistribution", "catalogue", "team", "movements"] as const)
    assert.throws(() => requireArea(staffAt, area), (error: { status: number }) => error.status === 404, area);
  await assert.rejects(listTeam(staffAt), (error: { status: number }) => error.status === 404);
  await assert.rejects(addTeamMember(staffAt, member(`team-staff2-${run}@example.com`, "STAFF"), origin), (error: { status: number }) => error.status === 404);
  // Staff register a delivery.
  const batch: BatchInput = { product: { id: product.id }, trackingMode: "BULK", unit: "KG", manufacturerBatchNumber: `LOT-${run}`, missingBatchReason: null, allergenCheckId: null, quantityQuality: "VERIFIED", quantityPerContainer: null, receivedContainerCount: null, acceptedContainerCount: null, rejectedContainerCount: null, quarantinedContainerCount: null, receivedQuantity: "20", acceptedQuantity: "20", rejectedQuantity: "0", quarantinedQuantity: "0", dateType: "NOT_APPLICABLE", printedExpiryDate: null, missingDateReason: "Synthetic fixture with no printed date", storageLocationId: storage.id, quarantineStorageLocationId: null, packagingCondition: "INTACT", deliveryTemperature: null, dispositionReason: null, qualityReviewNote: null, cost: null };
  const deliver = (row: BatchInput) => registerStock(staffAt, parseRegistration({ expectedLocationId: kitchen.id, supplier: { id: supplier.id }, receivedAt: new Date(Date.now() - 3_600_000).toISOString(), invoiceReference: `TEAM-${randomUUID()}`, notes: "Synthetic team test", batches: [row] }), randomUUID());
  await assert.rejects(deliver(batch), /A manager must confirm that printed dates do not apply/, "food-safety confirmations stay with managers");
  const bestBefore = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
  const receipt = await deliver({ ...batch, dateType: "BEST_BEFORE", printedExpiryDate: bestBefore, missingDateReason: null });
  const batchId = receipt.batchIds[0];
  // Staff record waste, and see neither balances nor other people's entries.
  const waste = async (context: InventoryContext, quantity: string) => {
    const b = await db.inventoryBatch.findUniqueOrThrow({ where: { id: batchId } });
    return recordMovement(context, parseMovement({ expectedLocationId: kitchen.id, requestKey: randomUUID(), batchId, containerId: null, bucket: "AVAILABLE", type: "WASTAGE", quantity, unit: "KG", occurredAt: new Date().toISOString(), referenceId: `W-${randomUUID()}`, notes: "Dropped", expectedRevision: b.stockRevision }));
  };
  const staffWaste = await waste(staffAt, "1");
  assert.equal(staffWaste.previousStockQuantity, null); assert.equal(staffWaste.updatedStockQuantity, null);
  const managerWaste = await waste(managerAt, "1");
  const staffHistory = await movementHistory(staffAt, new URLSearchParams());
  assert.deepEqual(staffHistory.items.map(item => item.transactionType).sort(), ["PURCHASE_RECEIPT", "WASTAGE"], "their delivery and their waste");
  assert(staffHistory.items.every(item => item.recordedBy === staff.userId) && !staffHistory.items.some(item => item.id === managerWaste.id), "staff see only their own entries from today");
  assert(staffHistory.items.every(item => item.previousStockQuantity === null && item.updatedStockQuantity === null));
  assert.equal((await movementHistory(managerAt, new URLSearchParams())).total >= 3, true, "managers see the whole ledger");
  const staffBalances = await balances(staffAt, new URLSearchParams());
  assert(staffBalances.items.length > 0 && staffBalances.items.every(item => item.bulkAvailableQuantity === null && item.bulkQuarantinedQuantity === null));
  assert.equal((await balances(managerAt, new URLSearchParams())).items.find(item => item.id === batchId)?.bulkAvailableQuantity?.toString(), "18000", "20 kg delivered, 2 kg wasted, in grams");
  assert.equal((await stockOptions(staffAt, new URLSearchParams())).access, "STAFF");
  pass("staff register deliveries and record waste without seeing balances or others’ entries; manager pages return 404");

  // --- Blind counts: staff never see recorded amounts; the manager explains a higher count when approving ---
  const draft = await createReconciliation(staffAt, parseCreate({ expectedLocationId: kitchen.id, requestKey: randomUUID(), productIds: [product.id], notes: "Synthetic blind count" }));
  const blind = await getReconciliation(staffAt, draft.id);
  assert(blind.items.length > 0 && blind.items.every(item => item.expectedQuantity === null && item.recordedWastage === null), "no recorded amounts for staff");
  const recorded = await getReconciliation(managerAt, draft.id);
  assert(recorded.items.every(item => item.expectedQuantity !== null), "managers see recorded amounts");
  const available = recorded.items.find(item => item.bucket === "AVAILABLE")!;
  assert.equal(available.expectedQuantity!.toFixed(), "18000", "18 kg recorded, in grams");
  // Staff count 19 kg without being told it's higher.
  const counts = recorded.items.map(item => ({ id: item.id, actualQuantity: item.id === available.id ? "19000" : item.expectedQuantity!.toFixed() }));
  const submitted = await changeReconciliation(staffAt, draft.id, parseReconciliation({ expectedLocationId: kitchen.id, requestKey: randomUUID(), expectedRevision: blind.revision, action: "SUBMIT", notes: "", items: counts }));
  assert.equal(submitted.status, "SUBMITTED");
  const bell = async (context: InventoryContext) => { const { items, missing } = await notifications(context); assert.deepEqual(missing, []); return items; };
  assert.match((await bell(managerAt)).find(item => item.kind === "approval")?.detail ?? "", /^Submitted today at /);
  assert(!(await bell(staffAt)).some(item => item.kind !== "count"), "staff aren't told about approvals");
  assert.deepEqual(await bell(await locationContext(owner, other.id)), [], "another restaurant's jobs never show");
  await assert.rejects(changeReconciliation(staffAt, draft.id, parseReconciliation({ expectedLocationId: kitchen.id, requestKey: randomUUID(), expectedRevision: submitted.revision, action: "APPROVE", notes: "", items: [] })), /Only a manager can approve/);
  await assert.rejects(changeReconciliation(managerAt, draft.id, parseReconciliation({ expectedLocationId: kitchen.id, requestKey: randomUUID(), expectedRevision: submitted.revision, action: "APPROVE", notes: "", items: [] })), /Say why it is higher before approving/);
  await assert.rejects(changeReconciliation(managerAt, draft.id, parseReconciliation({ expectedLocationId: kitchen.id, requestKey: randomUUID(), expectedRevision: submitted.revision, action: "APPROVE", notes: "", items: [{ id: available.id, actualQuantity: "20000", increaseReason: "FOUND" }] })), /Approval cannot change counts/);
  const approved = await changeReconciliation(managerAt, draft.id, parseReconciliation({ expectedLocationId: kitchen.id, requestKey: randomUUID(), expectedRevision: submitted.revision, action: "APPROVE", notes: "", items: [{ id: available.id, actualQuantity: "19000", increaseReason: "FOUND" }] }));
  assert.equal(approved.status, "APPROVED");
  const correction = await db.stockMovement.findFirstOrThrow({ where: { referenceId: draft.id, transactionType: "STOCK_RECONCILIATION" } });
  assert.equal(correction.quantity.toFixed(), "1000"); assert.match(correction.reason ?? "", /Found more of this batch/);
  assert.equal((await getReconciliation(managerAt, draft.id)).items.find(item => item.id === available.id)?.increaseReason, "FOUND");
  pass("blind counts: staff submit without recorded amounts; managers must explain higher counts at approval and can’t change them");

  // --- Notifications: a line per job, gone once it is done; staff only ever see counts ---
  assert(!(await bell(managerAt)).some(item => item.kind === "approval"), "approving clears the line");
  const day = (ahead: number) => new Date(Date.now() + ahead * 86_400_000).toISOString().slice(0, 10);
  const [tomorrowId] = (await deliver({ ...batch, manufacturerBatchNumber: `USE-${run}`, dateType: "USE_BY", printedExpiryDate: day(1), missingDateReason: null })).batchIds;
  const planned = (id: string) => db.expiryActionPlan.create({ data: { organisationId: org.id, restaurantLocationId: kitchen.id, batchId: id, unit: "G", kind: "USE_FIRST", quantity: 1000, dueAt: new Date(Date.now() - 60_000), notes: "Synthetic plan", createdBy: manager.userId } });
  const late = await planned(batchId);
  const managerBell = await bell(managerAt);
  assert.match(managerBell.find(item => item.kind === "use-by")?.title ?? "", /^1 batch reaches its use-by date tomorrow$/);
  assert.equal(managerBell.find(item => item.kind === "plan")?.title, "Finish an overdue plan");
  assert((await bell(staffAt)).every(item => item.kind === "count"), "no dates, plans or approvals for staff");
  await db.expiryActionPlan.update({ where: { id: late.id }, data: { status: "COMPLETED" } });
  assert(!(await bell(managerAt)).some(item => item.kind === "plan"), "finishing the plan clears the line");
  // Once food is past its use-by date the only advice is to take it out of use.
  await planned(tomorrowId);
  await db.inventoryBatch.update({ where: { id: tomorrowId }, data: { printedExpiryDate: new Date(`${day(-1)}T00:00:00Z`) } });
  assert.deepEqual((await bell(managerAt)).filter(item => ["expired", "use-by", "plan"].includes(item.kind)).map(item => item.kind), ["expired"]);
  pass("notifications: managers see dates, approvals and overdue plans until they are done; staff see counts only");

  // --- Role changes and removal ---
  await assert.rejects(changeTeamRole(managerAt, staff.userId, { expectedLocationId: kitchen.id, role: "MANAGER" }), /Only an owner or admin can make someone a manager/);
  await assert.rejects(changeTeamRole(managerAt, manager.userId, { expectedLocationId: kitchen.id, role: "STAFF" }), /can’t change your own access/);
  await assert.rejects(changeTeamRole(managerAt, owner, { expectedLocationId: kitchen.id, role: "STAFF" }), /can’t change this person’s access/, "owners can’t be edited from the team page");
  await assert.rejects(removeTeamMember(staffAt, manager.userId, kitchen.id), (error: { status: number }) => error.status === 404);
  await changeTeamRole(ownerAt, staff.userId, { expectedLocationId: kitchen.id, role: "MANAGER" });
  assert.equal((await locationContext(staff.userId, kitchen.id)).access, "MANAGER");
  await changeTeamRole(ownerAt, staff.userId, { expectedLocationId: kitchen.id, role: "STAFF" });
  const team = await listTeam(managerAt);
  assert.deepEqual(team.assignable, ["STAFF"]);
  assert.deepEqual(team.people.map(person => [person.role, person.editable, person.you]), [["OWNER", false, false], ["MANAGER", false, true], ["STAFF", true, false]]);
  assert.equal(team.people.find(person => person.role === "STAFF")?.email, staffEmail);
  const removed = await removeTeamMember(managerAt, staff.userId, kitchen.id);
  assert.equal(removed.organisationAccess, false);
  await assert.rejects(locationContext(staff.userId, kitchen.id), /not found/, "access ends on the next request");
  await assert.rejects(notifications(staffAt), (error: { status: number }) => error.status === 404, "and so do their notifications");
  assert.equal(await db.membership.count({ where: { organisationId: org.id, userId: staff.userId } }), 0, "no restaurants left, so no organisation access");
  await assert.rejects(removeTeamMember(managerAt, staff.userId, kitchen.id), /isn’t on the team/);
  pass("role changes respect who may give which role; removal ends access and organisation membership");

  // --- History and password flag ---
  const events = await db.teamEvent.findMany({ where: { organisationId: org.id }, orderBy: { createdAt: "asc" }, select: { action: true, role: true, actorUserId: true, targetUserId: true } });
  assert.deepEqual(events.map(event => [event.action, event.role, event.actorUserId === owner ? "owner" : "manager", event.targetUserId === staff.userId ? "staff" : "manager"]), [
    ["ADDED", "MANAGER", "owner", "manager"], ["ADDED", "STAFF", "manager", "staff"], ["ROLE_CHANGED", "MANAGER", "owner", "staff"], ["ROLE_CHANGED", "STAFF", "owner", "staff"], ["REMOVED", null, "manager", "staff"],
  ]);
  await assert.rejects(db.$executeRaw`UPDATE team_events SET role = 'MANAGER' WHERE organisation_id = ${org.id}::uuid`, /append-only/);
  await assert.rejects(db.$executeRaw`DELETE FROM team_events WHERE organisation_id = ${org.id}::uuid`, /append-only/);
  await assert.rejects(db.accountProfile.create({ data: { userId: `team-recipient-${run}`, kind: "RECIPIENT", recipientType: "INDIVIDUAL", passwordChangeRequired: true } }), /account_profile_password_change/);
  await passwordChanged(manager.userId);
  assert.equal((await db.accountProfile.findUniqueOrThrow({ where: { userId: manager.userId } })).passwordChangeRequired, false);
  pass("append-only team history; temporary-password flag only on organisation accounts and cleared after a change");

} finally {
  // The ledger is append-only, so the synthetic organisation stays, like the
  // stock engine's. Its two example.com logins stay in the branch's Neon Auth.
  await db.$disconnect();
}
