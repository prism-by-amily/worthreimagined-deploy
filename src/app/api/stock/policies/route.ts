import { activeContext } from "@/lib/inventory/context";
import { handle, input, json } from "@/lib/inventory/http";
import { savePolicy } from "@/lib/stock/queries";
export async function PUT(request: Request) {return handle(async()=>json(await savePolicy(await activeContext("counts"),await input(request,3000))));}
