import { revalidatePath } from "next/cache";
import { activeContext } from "@/lib/inventory/context";
import { handle, input, json } from "@/lib/inventory/http";
import { parseOfferInput } from "@/lib/redistribution/offers";
import { createOffer } from "@/lib/redistribution/service";

export async function POST(request: Request) {
  return handle(async () => {
    const result = await createOffer(await activeContext("redistribution"), parseOfferInput(await input(request, 6000)));
    revalidatePath("/redistribution");
    return json(result, result.replayed ? 200 : 201);
  });
}
