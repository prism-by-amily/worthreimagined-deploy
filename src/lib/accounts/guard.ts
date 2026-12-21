import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { InventoryError } from "@/lib/inventory/errors";

/**
 * Call inside the transaction that creates a membership. Raises for recipient
 * accounts (the database trigger is the backstop) and records the organisation
 * choice for accounts that haven't made one.
 */
export async function claimOrganisationAccount(userId: string, tx: Prisma.TransactionClient) {
  const existing = await tx.accountProfile.findUnique({ where: { userId } });
  if (existing?.kind === "RECIPIENT") throw new InventoryError(403, "Individual and charity accounts can’t run an organisation. Create a separate organisation account.");
  if (!existing) await tx.accountProfile.create({ data: { userId, kind: "ORGANISATION" } });
}
