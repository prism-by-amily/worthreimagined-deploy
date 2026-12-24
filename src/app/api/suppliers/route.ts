import { activeContext } from "@/lib/inventory/context";
import { searchSuppliers, supplierOptions } from "@/lib/inventory/catalogue";
import { handle, input, json } from "@/lib/inventory/http";
import { addSupplier, findSimilarSuppliers } from "@/lib/suppliers/service";
import { parseNewSupplier } from "@/lib/suppliers/suppliers";

export async function GET(request: Request) { return handle(async () => {
  const context = await activeContext("deliveries"), query = new URL(request.url).searchParams, similar = query.get("similar")?.trim();
  if (query.get("list") === "all") return json(await supplierOptions(context));
  return json(similar ? await findSimilarSuppliers(context, similar) : await searchSuppliers(context, request));
}); }
export async function POST(request: Request) { return handle(async () => {
  const context = await activeContext("deliveries", true);
  return json({ supplier: await addSupplier(context, parseNewSupplier(await input(request, 4000))) }, 201);
}); }
