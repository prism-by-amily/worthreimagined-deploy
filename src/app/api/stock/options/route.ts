import { activeContext } from "@/lib/inventory/context";
import { handle, json } from "@/lib/inventory/http";
import { stockOptions } from "@/lib/stock/queries";
export async function GET(request: Request) { return handle(async()=>json(await stockOptions(await activeContext("counts"),new URL(request.url).searchParams))); }
