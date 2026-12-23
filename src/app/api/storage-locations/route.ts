import { activeContext } from "@/lib/inventory/context";
import { createStorage, storageLocations } from "@/lib/inventory/locations";
import { handle, input, json } from "@/lib/inventory/http";

export async function GET() { return handle(async () => json({ items: await storageLocations(await activeContext("deliveries")) })); }
export async function POST(request: Request) { return handle(async () => { const context = await activeContext("deliveries", true); return json({ storage: await createStorage(context, await input(request)) }, 201); }); }
