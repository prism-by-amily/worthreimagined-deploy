import { activeContext } from "@/lib/inventory/context";
import { handle, json } from "@/lib/inventory/http";
import { getBatch } from "@/lib/inventory/queries";
import { uuid } from "@/lib/inventory/validation";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) { return handle(async () => {
  const context = await activeContext("inventory");
  return json(await getBatch(context, uuid((await params).id, "batch"), request));
}); }
