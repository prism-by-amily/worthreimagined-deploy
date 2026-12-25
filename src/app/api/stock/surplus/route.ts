import { activeContext } from "@/lib/inventory/context";
import { handle, json } from "@/lib/inventory/http";
import { surplusList } from "@/lib/stock/queries";
export async function GET() { return handle(async () => json(await surplusList(await activeContext("surplus")))); }
