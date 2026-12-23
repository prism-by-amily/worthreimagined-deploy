import { activeContext } from "@/lib/inventory/context";
import { handle, json } from "@/lib/inventory/http";
import { consumptionHistory } from "@/lib/stock/queries";
export async function GET(request: Request) { return handle(async()=>json(await consumptionHistory(await activeContext("analytics"),new URL(request.url).searchParams))); }
