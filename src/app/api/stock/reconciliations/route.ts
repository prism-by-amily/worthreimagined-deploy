import { activeContext } from "@/lib/inventory/context";
import { handle, input, json } from "@/lib/inventory/http";
import { parseCreate } from "@/lib/stock/domain";
import { createReconciliation } from "@/lib/stock/reconciliations";
import { reconciliationHistory } from "@/lib/stock/queries";
export async function GET(request: Request) { return handle(async()=>json(await reconciliationHistory(await activeContext("counts"),new URL(request.url).searchParams))); }
export async function POST(request: Request) { return handle(async()=>json(await createReconciliation(await activeContext("counts"),parseCreate(await input(request,8000))),201)); }
