import "server-only";
import { cache } from "react";
import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { currentUser } from "@/lib/organisations";
import { InventoryError } from "@/lib/inventory/errors";
import { claimOrganisationAccount } from "./guard";
import { locationAccess } from "./permissions";
import { homePath, type AccountSetup, type CollectionAddress } from "./input";

export type AccountProfileView = Prisma.AccountProfileGetPayload<object>;

/** Deduplicated per render. Identity always comes from the server session. */
export const profileFor = cache(async (userId: string, tx: Prisma.TransactionClient = getDb()) =>
  tx.accountProfile.findUnique({ where: { userId } }));

/** The signed-in person, their account profile and where they belong. Never throws for signed-out users. */
export async function accountState() {
  const user = await currentUser();
  if (!user) return { user: null, profile: null, home: homePath({ signedIn: false, verified: false, kind: null }) };
  const verified = user.emailVerified === true;
  // Unverified sessions never read account data.
  const profile = verified ? await profileFor(user.id) : null;
  return { user, profile, home: homePath({ signedIn: true, verified, kind: profile?.kind ?? null }) };
}

/** For recipient-only data: verified session plus a RECIPIENT profile, else a 401/403/404-free refusal. */
export async function requireRecipient() {
  const { user, profile } = await accountState();
  if (!user) throw new InventoryError(401, "Sign in to continue.");
  if (user.emailVerified !== true) throw new InventoryError(403, "Verify your email before accessing your workspace.", { email: "EMAIL_NOT_VERIFIED" });
  if (profile?.kind !== "RECIPIENT") throw new InventoryError(403, "Available food is for individual and charity accounts.");
  return { user, profile };
}

function conflict(error: unknown) {
  return (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2002"].includes(error.code)) ||
    (error instanceof Error && error.cause !== null && typeof error.cause === "object" && "originalCode" in error.cause && error.cause.originalCode === "40001");
}
export async function serializable<T>(run: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await getDb().$transaction(run, { isolationLevel: "Serializable" }); }
    catch (error) { if (conflict(error) && attempt < 4) continue; throw error; }
  }
}

const addressData = (address: CollectionAddress) => ({ addressLine1: address.addressLine1, addressLine2: address.addressLine2, town: address.town, postcode: address.postcode, collectionPhone: address.collectionPhone });

/**
 * Finishes sign-up for the session's user. Retrying the same submission returns
 * the same records; an account's type can't change once chosen.
 */
export async function setUpAccount(userId: string, setup: AccountSetup): Promise<{ kind: "RECIPIENT" } | { kind: "ORGANISATION"; organisationId: string; locationId: string }> {
  return serializable(async (tx) => {
    const existing = await tx.accountProfile.findUnique({ where: { userId } });
    if (setup.kind === "RECIPIENT") {
      if (existing?.kind === "ORGANISATION") throw new InventoryError(409, "This account is already set up for an organisation.");
      if (existing) {
        if (existing.recipientType !== setup.recipientType) throw new InventoryError(409, "This account is already set up. Reload to continue.");
        return { kind: "RECIPIENT" };
      }
      if (await tx.membership.count({ where: { userId } })) throw new InventoryError(409, "This account already belongs to an organisation.");
      await tx.accountProfile.create({ data: { userId, kind: "RECIPIENT", recipientType: setup.recipientType, charityName: setup.charityName, charityNumber: setup.charityNumber } });
      return { kind: "RECIPIENT" };
    }
    await claimOrganisationAccount(userId, tx);
    // Reuse what an earlier attempt created: an owned organisation of the same name and its restaurant.
    const organisation = await tx.organisation.findFirst({
      where: { name: { equals: setup.organisationName, mode: "insensitive" }, memberships: { some: { userId, role: "OWNER" } } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true },
    }) ?? await tx.organisation.create({
      data: { name: setup.organisationName, slug: randomUUID(), memberships: { create: { userId, role: "OWNER" } } }, select: { id: true },
    });
    const location = await tx.restaurantLocation.findFirst({
      where: { organisationId: organisation.id, archivedAt: null, name: { equals: setup.restaurantName, mode: "insensitive" } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true },
    });
    const saved = location
      ? await tx.restaurantLocation.update({ where: { id: location.id }, data: addressData(setup), select: { id: true } })
      : await tx.restaurantLocation.create({ data: { organisationId: organisation.id, name: setup.restaurantName, ...addressData(setup) }, select: { id: true } });
    return { kind: "ORGANISATION", organisationId: organisation.id, locationId: saved.id };
  });
}

/** Managers set where charities and individuals collect from. Inaccessible restaurants are 404. */
export async function updateCollectionAddress(userId: string, locationId: string, address: CollectionAddress) {
  return serializable(async (tx) => {
    const location = await tx.restaurantLocation.findFirst({
      where: { id: locationId, archivedAt: null, organisation: { memberships: { some: { userId } } } },
      select: { id: true, organisationId: true, organisation: { select: { memberships: { where: { userId }, select: { role: true } } } }, assignments: { where: { userId }, select: { role: true } } },
    });
    const access = location ? locationAccess(location.organisation.memberships[0]?.role, location.assignments[0]?.role) : null;
    if (!location || !access) throw new InventoryError(404, "Restaurant location not found.");
    if (access !== "MANAGER") throw new InventoryError(403, "Only a manager can change the collection address.");
    return tx.restaurantLocation.update({ where: { id: location.id }, data: addressData(address), select: { id: true, addressLine1: true, addressLine2: true, town: true, postcode: true, collectionPhone: true } });
  });
}
