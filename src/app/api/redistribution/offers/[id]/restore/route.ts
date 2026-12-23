import { revalidatePath } from "next/cache";
import { activeContext } from "@/lib/inventory/context";
import { InventoryError } from "@/lib/inventory/errors";
import { handle, input, json } from "@/lib/inventory/http";
import { uuid } from "@/lib/inventory/validation";
import { restoreOffer } from "@/lib/redistribution/service";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const context = await activeContext("redistribution");
    const body = await input(request, 500) as Record<string, unknown> | null;
    if (!body || Object.keys(body).some((key) => key !== "expectedLocationId") || body.expectedLocationId !== context.locationId) throw new InventoryError(409, "The restaurant changed. Reload this offer.");
    const result = await restoreOffer(context, uuid((await params).id, "offer"));
    revalidatePath("/redistribution");
    return json(result);
  });
}
