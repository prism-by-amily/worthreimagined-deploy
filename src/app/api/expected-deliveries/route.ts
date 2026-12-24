import { activeContext } from "@/lib/inventory/context";
import { handle, input, json } from "@/lib/inventory/http";
import { revalidateStock } from "@/lib/stock/revalidate";
import { parseNewExpected } from "@/lib/suppliers/expected";
import { addExpected, listExpected } from "@/lib/suppliers/expected-service";

export async function GET() { return handle(async () => json({ items: await listExpected(await activeContext("deliveries")) })); }
export async function POST(request: Request) { return handle(async () => {
  const context = await activeContext("catalogue");
  const delivery = await addExpected(context, parseNewExpected(await input(request, 2000)));
  revalidateStock();
  return json({ delivery }, 201);
}); }
