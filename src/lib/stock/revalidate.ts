import "server-only";
import { revalidatePath } from "next/cache";
export function revalidateStock() {
  for (const path of ["/inventory", "/dashboard", "/expiry-management", "/redistribution", "/allergens", "/stock-movements", "/stock-reconciliation", "/analytics"]) revalidatePath(path);
  for (const path of ["/inventory/containers/[id]", "/inventory/batches/[id]/labels", "/inventory/products/[id]/allergens"]) revalidatePath(path,"page");
}
