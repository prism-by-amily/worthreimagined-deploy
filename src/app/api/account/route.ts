import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { parseAccountSetup, homePath } from "@/lib/accounts/input";
import { setUpAccount } from "@/lib/accounts/profile";
import { LOCATION_COOKIE, requireInventoryUser } from "@/lib/inventory/context";
import { handle, input, json } from "@/lib/inventory/http";

// Finishes sign-up for the signed-in, verified user. The account type and every
// record are attached to the session's user, never to anything the client sends.
export async function POST(request: Request) { return handle(async () => {
  const user = await requireInventoryUser();
  const setup = parseAccountSetup(await input(request, 4000));
  const result = await setUpAccount(user.id, setup);
  if (result.kind === "ORGANISATION") {
    (await cookies()).set(LOCATION_COOKIE, result.locationId, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  }
  revalidatePath("/", "layout");
  return json({ kind: result.kind, home: homePath({ signedIn: true, verified: true, kind: result.kind }) }, 201);
}); }
