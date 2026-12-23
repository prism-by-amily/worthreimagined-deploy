import { activeContext } from "@/lib/inventory/context";
import { handle, input, json } from "@/lib/inventory/http";
import { getProductOpeningRule, saveProductOpeningRule } from "@/lib/inventory/product-opening-rules";
import { parseOpeningRule, uuid } from "@/lib/inventory/validation";

type Context = { params: Promise<{ id: string }> };
export async function GET(_request: Request, { params }: Context) {
  return handle(async () => json(await getProductOpeningRule(await activeContext("catalogue"), uuid((await params).id, "product"))));
}
export async function PATCH(request: Request, { params }: Context) {
  return handle(async () => {
    const context = await activeContext("catalogue");
    const id = uuid((await params).id, "product");
    const rule = parseOpeningRule(await input(request));
    return json(await saveProductOpeningRule(context, id, rule));
  });
}
