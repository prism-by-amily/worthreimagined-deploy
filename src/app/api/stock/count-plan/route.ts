import { activeContext } from "@/lib/inventory/context";
import { handle, json } from "@/lib/inventory/http";
import { countPlan } from "@/lib/stock/queries";
export async function GET() { return handle(async () => json(await countPlan(await activeContext("counts")))); }
