import { revalidatePath } from "next/cache";
import { parseAddress } from "@/lib/accounts/input";
import { updateCollectionAddress } from "@/lib/accounts/profile";
import { requireInventoryUser } from "@/lib/inventory/context";
import { handle, input, json } from "@/lib/inventory/http";
import { uuid } from "@/lib/inventory/validation";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireInventoryUser();
    const address = parseAddress(await input(request, 2000));
    const location = await updateCollectionAddress(user.id, uuid((await params).id, "restaurant location"), address);
    revalidatePath("/redistribution"); revalidatePath("/offers");
    return json({ location });
  });
}
