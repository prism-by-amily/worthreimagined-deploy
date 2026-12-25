import { activeContext } from "@/lib/inventory/context";
import { handle, input, json } from "@/lib/inventory/http";
import { parseMovement } from "@/lib/stock/domain";
import { recordMovement } from "@/lib/stock/movements";
import { movementHistory, movementPacks } from "@/lib/stock/queries";
import { revalidateStock } from "@/lib/stock/revalidate";
export async function GET(request: Request) { return handle(async () => {
  const context = await activeContext("waste"), search = new URL(request.url).searchParams, line = search.get("packsOf");
  return json(line === null ? await movementHistory(context, search) : await movementPacks(context, line, search));
}); }
export async function POST(request: Request) { return handle(async () => { const result=await recordMovement(await activeContext("waste"),parseMovement(await input(request,8000)));revalidateStock();return json(result); }); }
