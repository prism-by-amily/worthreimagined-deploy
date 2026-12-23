import { activeContext, locationContext } from "@/lib/inventory/context";
import { createSupplier, searchSuppliers } from "@/lib/inventory/catalogue";
import { getDb } from "@/lib/db";
import { handle, input, json } from "@/lib/inventory/http";
import { parseSupplier } from "@/lib/inventory/validation";
import { InventoryError } from "@/lib/inventory/errors";

export async function GET(request: Request) { return handle(async () => json(await searchSuppliers(await activeContext("deliveries"), request))); }
export async function POST(request: Request) { return handle(async () => {
  const context = await activeContext("deliveries", true);
  const draft = parseSupplier(await input(request));
  const supplier = await getDb().$transaction(async (tx) => {
    const fresh = await locationContext(context.userId, context.locationId, tx);
    if (!fresh.canRegisterStock) throw new InventoryError(403, "Stock registration access has changed.");
    return createSupplier(tx, fresh, draft);
  }, { isolationLevel: "Serializable" });
  return json({ supplier }, 201);
}); }
