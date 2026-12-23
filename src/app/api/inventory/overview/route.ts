import { activeContext } from "@/lib/inventory/context";
import { handle, json } from "@/lib/inventory/http";
import { inventoryOverview } from "@/lib/inventory/queries";

export async function GET() { return handle(async () => json(await inventoryOverview(await activeContext("inventory")))); }
