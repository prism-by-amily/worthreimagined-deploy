import { activeContext } from "@/lib/inventory/context";
import { handle, input, json } from "@/lib/inventory/http";
import { uuid } from "@/lib/inventory/validation";
import { parseActionInput } from "@/lib/expiry/actions";
import { getActionPlan, saveActionPlan } from "@/lib/expiry/action-plans";
import { revalidatePath } from "next/cache";

type Context = { params: Promise<{ id: string }> };
export async function GET(_request: Request, { params }: Context) {
  return handle(async () => json(await getActionPlan(await activeContext("expiry"), uuid((await params).id, "batch"))));
}
export async function POST(request: Request, { params }: Context) {
  return handle(async () => {
    const result = await saveActionPlan(await activeContext("expiry"), uuid((await params).id, "batch"), parseActionInput(await input(request, 6000)));
    for (const path of ["/inventory", "/expiry-management", "/redistribution"]) revalidatePath(path);
    for (const path of ["/inventory/batches/[id]/labels", "/inventory/containers/[id]", "/inventory/products/[id]/opening-rule"]) revalidatePath(path, "page");
    return json(result);
  });
}
