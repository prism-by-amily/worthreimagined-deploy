import { getInventoryBootstrap, requireInventoryUser } from "@/lib/inventory/context";
import { createRestaurant } from "@/lib/inventory/locations";
import { handle, input, json } from "@/lib/inventory/http";

export async function GET() { return handle(async () => { const user = await requireInventoryUser(); return json(await getInventoryBootstrap(user.id)); }); }
export async function POST(request: Request) { return handle(async () => { const user = await requireInventoryUser(); return json({ location: await createRestaurant(user.id, await input(request)) }, 201); }); }
