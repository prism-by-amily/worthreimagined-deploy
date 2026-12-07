import { getContainer } from "@/lib/inventory/containers";
import { handle, json } from "@/lib/inventory/http";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => json(await getContainer((await params).id)));
}
