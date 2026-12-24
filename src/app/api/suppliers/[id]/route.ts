import { activeContext } from "@/lib/inventory/context";
import { handle, input, json } from "@/lib/inventory/http";
import { uuid } from "@/lib/inventory/validation";
import { revalidateStock } from "@/lib/stock/revalidate";
import { updateSupplier } from "@/lib/suppliers/service";
import { parseSupplierUpdate } from "@/lib/suppliers/suppliers";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) { return handle(async () => {
  const context = await activeContext("catalogue");
  const id = uuid((await params).id, "supplier");
  const supplier = await updateSupplier(context, id, parseSupplierUpdate(await input(request, 4000)));
  revalidateStock();
  return json({ supplier });
}); }
