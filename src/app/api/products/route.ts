import { activeContext, locationContext } from "@/lib/inventory/context";
import { createProduct, productDto, searchProducts } from "@/lib/inventory/catalogue";
import { getDb } from "@/lib/db";
import { handle, input, json } from "@/lib/inventory/http";
import { parseProduct } from "@/lib/inventory/validation";
import { InventoryError } from "@/lib/inventory/errors";

export async function GET(request: Request) { return handle(async () => json(await searchProducts(await activeContext("deliveries"), request))); }
export async function POST(request: Request) { return handle(async () => {
  const context = await activeContext("deliveries", true);
  const draft = parseProduct(await input(request));
  const product = await getDb().$transaction(async (tx) => {
    const fresh = await locationContext(context.userId, context.locationId, tx);
    if (!fresh.canRegisterStock) throw new InventoryError(403, "Stock registration access has changed.");
    return createProduct(tx, fresh, draft);
  }, { isolationLevel: "Serializable" });
  return json({ product: productDto(product) }, 201);
}); }
