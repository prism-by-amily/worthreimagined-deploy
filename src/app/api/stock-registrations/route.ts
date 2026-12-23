import { activeContext } from "@/lib/inventory/context";
import { handle, input, json } from "@/lib/inventory/http";
import { parseRegistration } from "@/lib/inventory/validation";
import { registerStock } from "@/lib/inventory/register-stock";

export async function POST(request: Request) { return handle(async () => {
  const context = await activeContext("deliveries", true);
  const registration = parseRegistration(await input(request));
  const result = await registerStock(context, registration, request.headers.get("idempotency-key") ?? "");
  return json(result, result.replayed ? 200 : 201);
}); }
