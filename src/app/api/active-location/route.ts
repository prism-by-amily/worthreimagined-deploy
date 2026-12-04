import { cookies } from "next/headers";
import { LOCATION_COOKIE, locationContext, requireInventoryUser } from "@/lib/inventory/context";
import { handle, input, json } from "@/lib/inventory/http";
import { object, uuid } from "@/lib/inventory/validation";

export async function PUT(request: Request) { return handle(async () => {
  const user = await requireInventoryUser();
  const value = object(await input(request), ["locationId"]);
  const locationId = uuid(value.locationId, "restaurant location");
  await locationContext(user.id, locationId);
  (await cookies()).set(LOCATION_COOKIE, locationId, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return json({ locationId });
}); }
