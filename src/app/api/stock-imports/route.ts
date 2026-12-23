import { activeContext } from "@/lib/inventory/context";
import { handle, input, json } from "@/lib/inventory/http";
import { importStock, parseCsvImportRequest } from "@/lib/inventory/import-stock";

export async function POST(request: Request) {
  return handle(async () => {
    const context = await activeContext("deliveries", true);
    const result = await importStock(context, parseCsvImportRequest(await input(request, 350000)));
    return json(result, "result" in result && !result.result.replayed ? 201 : 200);
  });
}
