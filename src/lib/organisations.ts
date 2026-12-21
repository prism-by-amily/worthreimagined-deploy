import "server-only";
import { cache } from "react";
import { randomUUID } from "node:crypto";
import { auth } from "@/lib/auth/server";
import { getDb } from "@/lib/db";
import { InventoryError } from "@/lib/inventory/errors";
import { Prisma } from "@/generated/prisma/client";
import { claimOrganisationAccount } from "@/lib/accounts/guard";

export const currentUser = cache(async () => {
  // Verification and revocation must use current provider state, not a cached
  // user flag. React deduplicates this check within a server render.
  const { data, error } = await auth.getSession({ query: { disableCookieCache: "true" } });
  if (error) throw new Error("Unable to check your session. Please try again.");
  return data?.user ?? null;
});

// Keep the raw session available to the verification screen. Data access must
// use this guard so existing unverified sessions cannot bypass verification.
export async function verifiedUser() {
  const user = await currentUser();
  if (user && user.emailVerified !== true) throw new InventoryError(403, "Verify your email before accessing your workspace.", { email: "EMAIL_NOT_VERIFIED" });
  return user;
}

// Every data operation derives identity from the server-verified session.
export async function listOrganisations() {
  const user = await verifiedUser();
  if (!user) return null;
  return getDb().membership.findMany({
    where: { userId: user.id },
    select: { role: true, organisation: { select: { id: true, name: true } } },
    orderBy: { createdAt: "asc" },
    take: 100,
  });
}

export async function findOrganisation(id: string) {
  const user = await verifiedUser();
  if (!user) return null;
  return getDb().membership.findUnique({
    where: { organisationId_userId: { organisationId: id, userId: user.id } },
    select: { role: true, organisation: { select: { id: true, name: true } } },
  });
}

export async function createOrganisation(name: string) {
  const user = await verifiedUser();
  if (!user) throw new Error("Sign in to create an organisation.");
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 100) throw new Error("Use an organisation name between 2 and 100 characters.");
  // Reuse an organisation this user already owns, including records created
  // before duplicate protection. Serializable retries also cover simultaneous
  // submissions from different tabs or app instances.
  for (let attempt = 0; ; attempt++) {
    try {
      return await getDb().$transaction(async (tx) => {
        await claimOrganisationAccount(user.id, tx);
        const existing = await tx.organisation.findFirst({
          where: { name: { equals: trimmed, mode: "insensitive" }, memberships: { some: { userId: user.id, role: "OWNER" } } },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: { id: true, name: true },
        });
        if (existing) return { organisation: existing, created: false };
        const organisation = await tx.organisation.create({
          data: { name: trimmed, slug: randomUUID(), memberships: { create: { userId: user.id, role: "OWNER" } } },
          select: { id: true, name: true },
        });
        return { organisation, created: true };
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      // Prisma's Neon adapter can surface a commit conflict directly as a
      // DriverAdapterError rather than wrapping it in Prisma's P2034 error.
      const conflict = (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") ||
        (error instanceof Error && error.cause !== null && typeof error.cause === "object" && "originalCode" in error.cause && error.cause.originalCode === "40001");
      if (conflict && attempt < 4) continue;
      throw error;
    }
  }
}
