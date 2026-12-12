// The pending sign-up address identifies the account being verified. A browser
// may still have a session for a different account; that session must never
// replace the recipient or redirect this flow to the other account's workspace.
type VerificationUser = { email: string; emailVerified?: boolean };

export function verificationContext(pendingEmail: string | null | undefined, user?: VerificationUser | null) {
  const pending = pendingEmail?.trim() ?? "";
  const email = pending || user?.email.trim() || "";
  return {
    email,
    readOnly: Boolean(pending || user?.email),
    verified: Boolean(email && user?.emailVerified === true && user.email.trim().toLowerCase() === email.toLowerCase()),
  };
}
