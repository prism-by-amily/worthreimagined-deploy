import { activeContext } from "@/lib/inventory/context";
import { handle, input, json } from "@/lib/inventory/http";
import { uuid } from "@/lib/inventory/validation";
import { revalidateStock } from "@/lib/stock/revalidate";
import { parseExpectedUpdate } from "@/lib/suppliers/expected";
import { updateExpected } from "@/lib/suppliers/expected-service";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) { return handle(async () => {
  const context = await activeContext("catalogue");
  const id = uuid((await params).id, "expected delivery");
  const delivery = await updateExpected(context, id, parseExpectedUpdate(await input(request, 2000)));
  revalidateStock();
  return json({ delivery });
}); }
