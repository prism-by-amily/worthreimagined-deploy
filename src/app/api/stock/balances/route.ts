import { activeContext } from "@/lib/inventory/context";
import { handle, json } from "@/lib/inventory/http";
import { balances } from "@/lib/stock/queries";
export async function GET(request: Request) { return handle(async()=>json(await balances(await activeContext("waste"),new URL(request.url).searchParams))); }
