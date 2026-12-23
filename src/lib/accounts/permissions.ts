// Who may do what at a restaurant. Pure, so the whole matrix is unit-tested;
// every server check and the navigation read from here.

export type OrgRole = "OWNER" | "ADMIN" | "MEMBER";
export type LocationRole = "MANAGER" | "STAFF";
/** What a person can do at one restaurant. */
export type Access = "MANAGER" | "STAFF";

export const areas = [
  "dashboard", "inventory", "deliveries", "counts", "waste", "movements",
  "analytics", "expiry", "surplus", "redistribution", "catalogue", "team",
] as const;
/**
 * A part of the app. `deliveries`, `counts` and `waste` are the kitchen jobs
 * staff do; everything else, including stock levels, history, costs and
 * offers, is for managers.
 */
export type Area = typeof areas[number];

const staffAreas: ReadonlySet<Area> = new Set<Area>(["deliveries", "counts", "waste"]);

/** Owners and admins manage every restaurant. Members need a role at this one. */
export function locationAccess(orgRole: OrgRole | undefined, locationRole: LocationRole | undefined): Access | null {
  if (orgRole === "OWNER" || orgRole === "ADMIN") return "MANAGER";
  if (orgRole !== "MEMBER" || !locationRole) return null;
  return locationRole;
}

export function canUse(access: Access, area: Area) {
  return access === "MANAGER" || staffAreas.has(area);
}

export function homeForAccess(access: Access) {
  return access === "MANAGER" ? "/dashboard" : "/stock-reconciliation";
}

type Person = { orgRole: OrgRole | undefined; locationRole: LocationRole | undefined };

/** Owners and admins give any role; a restaurant's managers add staff there. */
export function canAssignRole(actor: Person, role: LocationRole) {
  if (actor.orgRole === "OWNER" || actor.orgRole === "ADMIN") return true;
  return actor.orgRole === "MEMBER" && actor.locationRole === "MANAGER" && role === "STAFF";
}

/**
 * Changing or removing someone's access at one restaurant. Only members are
 * managed this way: owners and admins hold organisation roles, so the team
 * page can never lock an organisation out of itself. Nobody edits their own access.
 */
export function canChangeMember(actor: Person & { userId: string }, target: Person & { userId: string }) {
  if (actor.userId === target.userId || target.orgRole !== "MEMBER") return false;
  if (actor.orgRole === "OWNER" || actor.orgRole === "ADMIN") return true;
  return actor.orgRole === "MEMBER" && actor.locationRole === "MANAGER" && target.locationRole === "STAFF";
}
