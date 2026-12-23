import { parseAllergenInput } from "@/lib/allergens/allergens";
import { getProductAllergens, saveProductAllergens } from "@/lib/allergens/service";
import { activeContext } from "@/lib/inventory/context";
import { handle, input, json } from "@/lib/inventory/http";
import { uuid } from "@/lib/inventory/validation";
import { revalidateStock } from "@/lib/stock/revalidate";

type Context = { params: Promise<{ id: string }> };
export async function GET(_request: Request, { params }: Context) {
  return handle(async () => json(await getProductAllergens(await activeContext("catalogue"), uuid((await params).id, "product"))));
}
export async function POST(request: Request, { params }: Context) {
  return handle(async () => {
    const context = await activeContext("catalogue");
    const id = uuid((await params).id, "product");
    const saved = await saveProductAllergens(context, id, parseAllergenInput(await input(request, 40_000)));
    revalidateStock();
    return json(saved);
  });
}
