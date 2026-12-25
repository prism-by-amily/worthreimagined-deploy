import assert from "node:assert/strict";
import test from "node:test";
import { areas, canAssignRole, canChangeMember, canUse, homeForAccess, locationAccess, type Area } from "@/lib/accounts/permissions";

test("owners and admins manage every restaurant; members need a role there", () => {
  assert.equal(locationAccess("OWNER", undefined), "MANAGER");
  assert.equal(locationAccess("ADMIN", "STAFF"), "MANAGER", "an org admin is never reduced by a stray location row");
  assert.equal(locationAccess("MEMBER", "MANAGER"), "MANAGER");
  assert.equal(locationAccess("MEMBER", "STAFF"), "STAFF");
  assert.equal(locationAccess("MEMBER", undefined), null, "a member without a role here has no access");
  assert.equal(locationAccess(undefined, "MANAGER"), null, "a location row without org membership grants nothing");
});

test("staff only reach counts, deliveries and waste; managers reach everything", () => {
  const staff = new Set<Area>(["counts", "deliveries", "waste"]);
  for (const area of areas) {
    assert.equal(canUse("MANAGER", area), true, `manager ${area}`);
    assert.equal(canUse("STAFF", area), staff.has(area), `staff ${area}`);
  }
  assert.equal(homeForAccess("MANAGER"), "/dashboard");
  assert.equal(homeForAccess("STAFF"), "/stock-reconciliation");
});

test("who can give which role", () => {
  assert.equal(canAssignRole({ orgRole: "OWNER", locationRole: undefined }, "MANAGER"), true);
  assert.equal(canAssignRole({ orgRole: "ADMIN", locationRole: undefined }, "STAFF"), true);
  assert.equal(canAssignRole({ orgRole: "MEMBER", locationRole: "MANAGER" }, "STAFF"), true, "managers add staff");
  assert.equal(canAssignRole({ orgRole: "MEMBER", locationRole: "MANAGER" }, "MANAGER"), false, "managers can't make managers");
  assert.equal(canAssignRole({ orgRole: "MEMBER", locationRole: "STAFF" }, "STAFF"), false);
  assert.equal(canAssignRole({ orgRole: "MEMBER", locationRole: undefined }, "STAFF"), false, "not a manager of this restaurant");
});

test("who can change or remove whom", () => {
  const owner = { userId: "o", orgRole: "OWNER" as const, locationRole: undefined };
  const manager = { userId: "m", orgRole: "MEMBER" as const, locationRole: "MANAGER" as const };
  const staff = { userId: "s", orgRole: "MEMBER" as const, locationRole: "STAFF" as const };
  const otherManager = { userId: "m2", orgRole: "MEMBER" as const, locationRole: "MANAGER" as const };
  assert.equal(canChangeMember(owner, staff), true);
  assert.equal(canChangeMember(owner, manager), true);
  assert.equal(canChangeMember(manager, staff), true);
  assert.equal(canChangeMember(manager, otherManager), false, "managers manage staff only");
  assert.equal(canChangeMember(staff, staff), false);
  assert.equal(canChangeMember(manager, manager), false, "nobody changes their own access");
  assert.equal(canChangeMember(owner, { userId: "a", orgRole: "ADMIN", locationRole: undefined }), false, "owners and admins aren't managed here");
  assert.equal(canChangeMember(owner, owner), false);
});
