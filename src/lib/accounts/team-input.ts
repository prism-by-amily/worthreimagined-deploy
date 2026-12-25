import { InventoryError } from "@/lib/inventory/errors";
import { choice, object, text, uuid } from "@/lib/inventory/validation";
import type { LocationRole } from "./permissions";

export const locationRoles = ["MANAGER", "STAFF"] as const satisfies readonly LocationRole[];
/** Neon Auth accepts 8–128. A temporary password is typed by hand, so ask for a little more. */
export const PASSWORD_MIN = 10, PASSWORD_MAX = 128;

export type NewTeamMember = { expectedLocationId: string; name: string; email: string; password: string; role: LocationRole };
export type RoleChange = { expectedLocationId: string; role: LocationRole };
export type Removal = { expectedLocationId: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function email(input: unknown): string {
  const value = typeof input === "string" ? input.trim().toLowerCase() : "";
  if (!EMAIL.test(value) || value.length > 254) throw new InventoryError(422, "Check the email address.", { email: "Enter the email address they will sign in with." });
  return value;
}

function password(input: unknown): string {
  // Never trimmed or normalised: it goes to Neon Auth exactly as typed and is never stored here.
  if (typeof input !== "string" || input.length < PASSWORD_MIN || input.length > PASSWORD_MAX)
    throw new InventoryError(422, "Check the temporary password.", { password: `Use ${PASSWORD_MIN}–${PASSWORD_MAX} characters.` });
  return input;
}

const role = (input: unknown) => choice(input, locationRoles, "a role");

export function parseNewMember(input: unknown): NewTeamMember {
  const v = object(input, ["expectedLocationId", "name", "email", "password", "role"]);
  return { expectedLocationId: uuid(v.expectedLocationId, "restaurant"), name: text(v.name, "name", 100, true)!, email: email(v.email), password: password(v.password), role: role(v.role) };
}

export function parseRoleChange(input: unknown): RoleChange {
  const v = object(input, ["expectedLocationId", "role"]);
  return { expectedLocationId: uuid(v.expectedLocationId, "restaurant"), role: role(v.role) };
}

export function parseRemoval(input: unknown): Removal {
  const v = object(input, ["expectedLocationId"]);
  return { expectedLocationId: uuid(v.expectedLocationId, "restaurant") };
}

/** Neon Auth user IDs are UUIDs; anything else can't be a teammate. */
export const userId = (input: unknown) => uuid(input, "person");
