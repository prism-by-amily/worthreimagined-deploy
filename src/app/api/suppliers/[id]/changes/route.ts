import { activeContext } from "@/lib/inventory/context";
import { handle, input, json } from "@/lib/inventory/http";
import { uuid } from "@/lib/inventory/validation";
import { revalidateStock } from "@/lib/stock/revalidate";
import { reportChange } from "@/lib/suppliers/service";
import { parseChangeReport } from "@/lib/suppliers/suppliers";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) { return handle(async () => {
  const context = await activeContext("catalogue");
  const id = uuid((await params).id, "supplier");
  const report = await reportChange(context, id, parseChangeReport(await input(request, 10_000)));
  revalidateStock();
  return json(report, 201);
}); }
