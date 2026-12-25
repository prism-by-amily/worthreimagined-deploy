import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { InventoryError } from "@/lib/inventory/errors";
import { locationContext, requireArea, type InventoryContext } from "@/lib/inventory/context";
import { claimOrganisationAccount } from "./guard";
import { canAssignRole, canChangeMember, type LocationRole, type OrgRole } from "./permissions";
import { serializable } from "./profile";
import type { NewTeamMember, RoleChange } from "./team-input";

export type TeamPerson = {
  userId: string; name: string | null; email: string | null; emailVerified: boolean;
  /** OWNER and ADMIN come from the organisation and cover every restaurant. */
  role: Exclude<OrgRole, "MEMBER"> | LocationRole; editable: boolean; you: boolean; addedAt: string | null;
};
export type TeamView = { locationId: string; locationName: string; assignable: LocationRole[]; people: TeamPerson[] };

type AuthUser = { id: string; name: string | null; email: string; emailVerified: boolean };

/** Read-only lookups in Neon Auth's own table. The app never writes there. */
async function authUsers(tx: Prisma.TransactionClient, ids: string[]) {
  if (!ids.length) return new Map<string, AuthUser>();
  const rows = await tx.$queryRaw<AuthUser[]>`SELECT id::text AS id, name, email, "emailVerified" FROM neon_auth."user" WHERE id::text = ANY(${ids}::text[])`;
  return new Map(rows.map(row => [row.id, row]));
}
async function authUserByEmail(email: string) {
  const [row] = await getDb().$queryRaw<AuthUser[]>`SELECT id::text AS id, name, email, "emailVerified" FROM neon_auth."user" WHERE lower(email) = ${email} LIMIT 1`;
  return row ?? null;
}

/** The signed-in person at this restaurant, rechecked inside the transaction. Staff get the usual 404. */
async function actorAt(tx: Prisma.TransactionClient, c: InventoryContext, expectedLocationId: string) {
  if (expectedLocationId !== c.locationId) throw new InventoryError(409, "The restaurant changed. Reload before saving.");
  const fresh = await locationContext(c.userId, c.locationId, tx);
  if (fresh.organisationId !== c.organisationId) throw new InventoryError(409, "The organisation changed.");
  requireArea(fresh, "team");
  const assignment = await tx.locationMembership.findUnique({ where: { restaurantLocationId_userId: { restaurantLocationId: fresh.locationId, userId: fresh.userId } }, select: { role: true } });
  return { fresh, actor: { userId: fresh.userId, orgRole: fresh.role, locationRole: assignment?.role } };
}

/** The person being changed, as a member of this restaurant. Anyone else looks missing. */
async function targetAt(tx: Prisma.TransactionClient, fresh: InventoryContext, userId: string) {
  const membership = await tx.membership.findUnique({ where: { organisationId_userId: { organisationId: fresh.organisationId, userId } }, select: { role: true } });
  const assignment = await tx.locationMembership.findUnique({ where: { restaurantLocationId_userId: { restaurantLocationId: fresh.locationId, userId } }, select: { role: true } });
  if (!membership || (membership.role === "MEMBER" && !assignment)) throw new InventoryError(404, "This person isn’t on the team here.");
  return { userId, orgRole: membership.role, locationRole: assignment?.role };
}

export async function listTeam(c: InventoryContext): Promise<TeamView> {
  return serializable(async (tx) => {
    const { fresh, actor } = await actorAt(tx, c, c.locationId);
    const [location, leaders, assigned] = await Promise.all([
      tx.restaurantLocation.findUniqueOrThrow({ where: { id: fresh.locationId }, select: { name: true } }),
      tx.membership.findMany({ where: { organisationId: fresh.organisationId, role: { in: ["OWNER", "ADMIN"] } }, select: { userId: true, role: true, createdAt: true } }) as Promise<{ userId: string; role: "OWNER" | "ADMIN"; createdAt: Date }[]>,
      tx.locationMembership.findMany({ where: { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId, membership: { role: "MEMBER" } }, select: { userId: true, role: true, createdAt: true } }),
    ]);
    const users = await authUsers(tx, [...leaders, ...assigned].map(person => person.userId));
    const rank = { OWNER: 0, ADMIN: 1, MANAGER: 2, STAFF: 3 } as const;
    const people = [
      ...leaders.map(person => ({ ...person, target: { userId: person.userId, orgRole: person.role, locationRole: undefined } })),
      ...assigned.map(person => ({ ...person, target: { userId: person.userId, orgRole: "MEMBER" as const, locationRole: person.role } })),
    ].map(({ userId, role, createdAt, target }): TeamPerson => {
      const user = users.get(userId);
      return { userId, name: user?.name?.trim() || null, email: user?.email ?? null, emailVerified: user?.emailVerified === true, role, editable: canChangeMember(actor, target), you: userId === actor.userId, addedAt: createdAt.toISOString() };
    }).sort((a, b) => rank[a.role] - rank[b.role] || (a.name ?? a.email ?? "").localeCompare(b.name ?? b.email ?? "", "en-GB", { sensitivity: "base" }));
    return { locationId: fresh.locationId, locationName: location.name, assignable: (["MANAGER", "STAFF"] as const).filter(role => canAssignRole(actor, role)), people };
  });
}

const authBase = () => {
  const base = process.env.NEON_AUTH_BASE_URL;
  if (!base) throw new InventoryError(503, "Sign-in isn’t configured, so new logins can’t be created.");
  return base.replace(/\/$/, "");
};

/**
 * Creates the login through Neon Auth's own sign-up, as the app's origin, then
 * signs that new session straight out: the manager never holds it. The
 * temporary password goes only to Neon Auth.
 */
async function createLogin(origin: string, member: NewTeamMember): Promise<string | null> {
  const base = authBase();
  const response = await fetch(`${base}/sign-up/email`, {
    method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ name: member.name, email: member.email, password: member.password }),
  }).catch(() => { throw new InventoryError(502, "Couldn’t reach the sign-in service. Try again."); });
  const body = await response.json().catch(() => null) as { user?: { id?: unknown }; code?: unknown; message?: unknown } | null;
  // Someone signed up with this email in the meantime: treat it as an existing account.
  if (body?.code === "USER_ALREADY_EXISTS" || body?.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL") return null;
  if (!response.ok || typeof body?.user?.id !== "string") {
    if (String(body?.code ?? "").startsWith("PASSWORD")) throw new InventoryError(422, "Choose a different temporary password.", { password: typeof body?.message === "string" ? body.message : "This password isn’t accepted." });
    throw new InventoryError(502, "The sign-in service didn’t create the login. Try again.");
  }
  const session = response.headers.getSetCookie().find(cookie => /^(__Secure-)?neon-auth\.session_token=/.test(cookie))?.split(";")[0];
  if (session) await fetch(`${base}/sign-out`, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json", Origin: origin, Cookie: session }, body: "{}", signal: AbortSignal.timeout(15000) }).catch(() => {});
  return body.user.id;
}

/**
 * Adds someone to this restaurant. A new email gets a login with the temporary
 * password; an existing organisation account keeps its own password. The same
 * request again returns the same result.
 */
export async function addTeamMember(c: InventoryContext, member: NewTeamMember, origin: string) {
  // Permission first, so nobody can create logins without the right to add them.
  await serializable(async (tx) => {
    const { actor } = await actorAt(tx, c, member.expectedLocationId);
    if (!canAssignRole(actor, member.role)) throw new InventoryError(403, member.role === "MANAGER" ? "Only an owner or admin can add a manager." : "You can’t add people here.");
  });
  let user = await authUserByEmail(member.email);
  let created = false;
  if (!user) {
    const id = await createLogin(origin, member);
    created = id !== null;
    user = id ? { id, name: member.name, email: member.email, emailVerified: false } : await authUserByEmail(member.email);
    if (!user) throw new InventoryError(502, "The sign-in service didn’t create the login. Try again.");
  }
  const { id: userId, emailVerified } = user;
  return serializable(async (tx) => {
    const { fresh, actor } = await actorAt(tx, c, member.expectedLocationId);
    if (!canAssignRole(actor, member.role)) throw new InventoryError(403, member.role === "MANAGER" ? "Only an owner or admin can add a manager." : "You can’t add people here.");
    if (userId === actor.userId) throw new InventoryError(409, "You’re already on the team here.");
    const profile = await tx.accountProfile.findUnique({ where: { userId } });
    if (profile?.kind === "RECIPIENT") throw new InventoryError(409, "This email belongs to an individual or charity account. Ask them to use a different email for work.", { email: "Use a different email address." });
    await claimOrganisationAccount(userId, tx);
    // A login made here starts with the temporary password. So does one made by an
    // earlier attempt whose save failed: never verified and never set up.
    if (created || !profile && !emailVerified) await tx.accountProfile.update({ where: { userId }, data: { passwordChangeRequired: true } });
    const membership = await tx.membership.findUnique({ where: { organisationId_userId: { organisationId: fresh.organisationId, userId } }, select: { role: true } });
    if (membership && membership.role !== "MEMBER") throw new InventoryError(409, "They’re an owner or admin, so they already manage every restaurant.");
    const existing = await tx.locationMembership.findUnique({ where: { restaurantLocationId_userId: { restaurantLocationId: fresh.locationId, userId } }, select: { role: true } });
    if (existing) {
      if (existing.role === member.role) return { userId, created, existing: !created };
      throw new InventoryError(409, "They’re already on the team here. Change their role instead.");
    }
    if (!membership) await tx.membership.create({ data: { organisationId: fresh.organisationId, userId, role: "MEMBER" } });
    await tx.locationMembership.create({ data: { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId, userId, role: member.role, createdBy: actor.userId } });
    await tx.teamEvent.create({ data: { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId, actorUserId: actor.userId, targetUserId: userId, action: "ADDED", role: member.role } });
    return { userId, created, existing: !created };
  });
}

export async function changeTeamRole(c: InventoryContext, userId: string, change: RoleChange) {
  return serializable(async (tx) => {
    const { fresh, actor } = await actorAt(tx, c, change.expectedLocationId);
    const target = await targetAt(tx, fresh, userId);
    if (!canChangeMember(actor, target)) throw new InventoryError(403, userId === actor.userId ? "You can’t change your own access." : "You can’t change this person’s access.");
    if (!canAssignRole(actor, change.role)) throw new InventoryError(403, "Only an owner or admin can make someone a manager.");
    if (target.locationRole === change.role) return { userId, role: change.role };
    await tx.locationMembership.update({ where: { restaurantLocationId_userId: { restaurantLocationId: fresh.locationId, userId } }, data: { role: change.role } });
    await tx.teamEvent.create({ data: { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId, actorUserId: actor.userId, targetUserId: userId, action: "ROLE_CHANGED", role: change.role } });
    return { userId, role: change.role };
  });
}

/**
 * Takes away access to this restaurant, and to the organisation once they have
 * no restaurant left. Their login stays: it may be used elsewhere.
 */
export async function removeTeamMember(c: InventoryContext, userId: string, expectedLocationId: string) {
  return serializable(async (tx) => {
    const { fresh, actor } = await actorAt(tx, c, expectedLocationId);
    const target = await targetAt(tx, fresh, userId);
    if (!canChangeMember(actor, target)) throw new InventoryError(403, userId === actor.userId ? "You can’t remove yourself." : "You can’t remove this person.");
    await tx.locationMembership.delete({ where: { restaurantLocationId_userId: { restaurantLocationId: fresh.locationId, userId } } });
    const elsewhere = await tx.locationMembership.count({ where: { organisationId: fresh.organisationId, userId } });
    if (!elsewhere) await tx.membership.delete({ where: { organisationId_userId: { organisationId: fresh.organisationId, userId } } });
    await tx.teamEvent.create({ data: { organisationId: fresh.organisationId, restaurantLocationId: fresh.locationId, actorUserId: actor.userId, targetUserId: userId, action: "REMOVED" } });
    return { userId, removed: true, organisationAccess: elsewhere > 0 };
  });
}

/** After a first sign-in with a temporary password. Only ever clears the flag for the signed-in user. */
export async function passwordChanged(userId: string) {
  await getDb().accountProfile.updateMany({ where: { userId, passwordChangeRequired: true }, data: { passwordChangeRequired: false } });
}
