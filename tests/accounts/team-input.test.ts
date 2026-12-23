import assert from "node:assert/strict";
import test from "node:test";
import { email, parseNewMember, parseRemoval, parseRoleChange, userId } from "@/lib/accounts/team-input";
import { navigationFor } from "@/lib/app-navigation";

const location = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const valid = { expectedLocationId: location, name: " Sam Cook ", email: " Sam@Example.COM ", password: "  spaced pass  ", role: "STAFF" };

test("a new teammate is parsed strictly, with the password exactly as typed", () => {
  assert.deepEqual(parseNewMember(valid), { expectedLocationId: location, name: "Sam Cook", email: "sam@example.com", password: "  spaced pass  ", role: "STAFF" });
  assert.throws(() => parseNewMember({ ...valid, organisationId: location }), /Unexpected input fields/, "the client never chooses the organisation");
  assert.throws(() => parseNewMember({ ...valid, role: "OWNER" }), /Choose a role/, "organisation roles are never given here");
  assert.throws(() => parseNewMember({ ...valid, password: "short" }), (error: { fields: Record<string, string> }) => !!error.fields.password);
  assert.throws(() => parseNewMember({ ...valid, password: "x".repeat(129) }), (error: { fields: Record<string, string> }) => !!error.fields.password);
  assert.throws(() => parseNewMember({ ...valid, name: "" }), /Check name/);
});

test("emails are trimmed and lower-cased, and malformed ones refused", () => {
  assert.equal(email("  A.B@Kitchen.co.uk "), "a.b@kitchen.co.uk");
  for (const bad of ["", "no-at-sign", "two@@example.com", "a@b", "spaces in@example.com", 42, null]) assert.throws(() => email(bad), /Check the email/, String(bad));
});

test("role changes and removals name only the restaurant they apply to", () => {
  assert.deepEqual(parseRoleChange({ expectedLocationId: location, role: "MANAGER" }), { expectedLocationId: location, role: "MANAGER" });
  assert.throws(() => parseRoleChange({ expectedLocationId: location, role: "MANAGER", userId: location }), /Unexpected input fields/);
  assert.deepEqual(parseRemoval({ expectedLocationId: location }), { expectedLocationId: location });
  assert.throws(() => userId("synthetic-user"), /Invalid person/);
});

test("staff see only their jobs in the menu, under their own names", () => {
  const staff = navigationFor("STAFF").flatMap(group => group.items.map(item => [item.label, item.href]));
  assert.deepEqual(staff, [["Deliveries", "/inventory"], ["Count stock", "/stock-reconciliation"], ["Waste", "/stock-movements"]]);
  const manager = navigationFor("MANAGER").flatMap(group => group.items.map(item => item.href));
  for (const href of ["/dashboard", "/inventory", "/analytics", "/redistribution", "/team"]) assert(manager.includes(href), href);
});
