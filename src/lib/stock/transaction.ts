import "server-only";
import { createHash } from "node:crypto";
import { getDb } from "@/lib/db";
import { locationContext, type InventoryContext } from "@/lib/inventory/context";
import { InventoryError } from "@/lib/inventory/errors";
import type { Prisma } from "@/generated/prisma/client";

export const scope = (c: InventoryContext) => ({ organisationId: c.organisationId, restaurantLocationId: c.locationId });
export const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
function retryable(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  if ("code" in error && ["P2034", "P2002", "40001", "40P01"].includes(String(error.code))) return true;
  if ("originalCode" in error && ["40001", "40P01"].includes(String(error.originalCode))) return true;
  return "cause" in error && retryable(error.cause);
}
export async function stockTransaction<T>(context: InventoryContext, expectedLocationId: string, run: (tx: Prisma.TransactionClient, fresh: InventoryContext) => Promise<T>, access: "read" | "write" | "manage" = "write") {
  if (expectedLocationId !== context.locationId) throw new InventoryError(409, "The restaurant changed. Reload before saving.");
  for (let attempt = 0; ; attempt++) {
    try {
      return await getDb().$transaction(async tx => {
        const fresh = await locationContext(context.userId, context.locationId, tx);
        if (fresh.organisationId !== context.organisationId) throw new InventoryError(409, "The organisation changed.");
        if (access === "manage" && !fresh.canManage) throw new InventoryError(403, "Only an owner or admin can approve stock checks or manage corrections.");
        if (access === "write" && !fresh.canRegisterStock) throw new InventoryError(403, "You need stock registration permission to record stock changes or counts.");
        return run(tx, fresh);
      }, { isolationLevel: "Serializable", timeout: 30000, maxWait: 5000 });
    } catch (error) {
      if (attempt < 4 && retryable(error)) continue;
      if (retryable(error)) throw new InventoryError(409, "Stock changed concurrently. Reload and retry.");
      throw error;
    }
  }
}
