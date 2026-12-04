import { getDb } from "@/lib/db";
import { locationContext, requireInventoryUser } from "@/lib/inventory/context";
import { handle, input, json } from "@/lib/inventory/http";
import { InventoryError } from "@/lib/inventory/errors";
import { object, text, uuid } from "@/lib/inventory/validation";

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) { return handle(async () => {
  const user = await requireInventoryUser();
  const id = uuid((await params).id, "restaurant location");
  const value = object(await input(request), ["userId", "canRegisterStock"]);
  const userId = text(value.userId, "member", 200, true)!;
  if (typeof value.canRegisterStock !== "boolean") throw new InventoryError(422, "Choose stock-registration permission.");
  const canRegisterStock = value.canRegisterStock;
  const assignment = await getDb().$transaction(async (tx) => {
    const context = await locationContext(user.id, id, tx);
    if (!context.canManage) throw new InventoryError(403, "Only an owner or admin may assign location access.");
    if (!await tx.membership.findUnique({ where: { organisationId_userId: { organisationId: context.organisationId, userId } } })) throw new InventoryError(404, "Organisation member not found.");
    return tx.locationMembership.upsert({ where: { restaurantLocationId_userId: { restaurantLocationId: id, userId } }, create: { organisationId: context.organisationId, restaurantLocationId: id, userId, canRegisterStock }, update: { canRegisterStock } });
  }, { isolationLevel: "Serializable" });
  return json({ assignment });
}); }
