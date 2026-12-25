import { auth } from "@/lib/auth/server";
import { passwordChanged } from "@/lib/accounts/team";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/accounts/team-input";
import { InventoryError } from "@/lib/inventory/errors";
import { requireInventoryUser } from "@/lib/inventory/context";
import { handle, input, json } from "@/lib/inventory/http";
import { object } from "@/lib/inventory/validation";

/**
 * Replaces a temporary password. The change goes through Neon Auth with the
 * caller's own session, so the flag only clears once the password really changed.
 */
export async function POST(request: Request) { return handle(async () => {
  const user = await requireInventoryUser();
  const value = object(await input(request, 1000), ["currentPassword", "newPassword"]);
  const { currentPassword, newPassword } = value;
  if (typeof currentPassword !== "string" || !currentPassword) throw new InventoryError(422, "Enter your temporary password.", { currentPassword: "Enter the password you signed in with." });
  if (typeof newPassword !== "string" || newPassword.length < PASSWORD_MIN || newPassword.length > PASSWORD_MAX) throw new InventoryError(422, "Choose a new password.", { newPassword: `Use ${PASSWORD_MIN}–${PASSWORD_MAX} characters.` });
  if (newPassword === currentPassword) throw new InventoryError(422, "Choose a password you haven’t used here.", { newPassword: "It must be different from the temporary password." });
  // Ends sessions elsewhere, including any the manager's set-up might have left.
  const { error } = await auth.changePassword({ currentPassword, newPassword, revokeOtherSessions: true });
  // The SDK reports normalised codes, not Better Auth's own.
  if (error?.code === "invalid_credentials") throw new InventoryError(422, "The temporary password isn’t right.", { currentPassword: "Check the password you signed in with." });
  if (error?.code === "weak_password") throw new InventoryError(422, "Choose a different new password.", { newPassword: error.message ?? "This password isn’t accepted." });
  if (error?.code === "identity_not_found") throw new InventoryError(409, "This account signs in with Google or Apple, so there’s no password to change.");
  if (error) throw new InventoryError(502, "Your password couldn’t be changed. Try again.");
  await passwordChanged(user.id);
  return json({ changed: true });
}); }
