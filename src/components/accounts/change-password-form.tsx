"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { PrismLoader } from "@/components/prism-loader";
import { inventoryRequest, InventoryRequestError, messageFor } from "@/components/inventory/client-api";
import { getFreshSession } from "@/lib/auth/client";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/accounts/team-input";

export function ChangePasswordForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [navigating, startNavigation] = useTransition();
  const busy = pending || navigating;
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const currentPassword = String(form.get("currentPassword") ?? ""), newPassword = String(form.get("newPassword") ?? "");
    if (newPassword !== String(form.get("confirmPassword") ?? "")) { setError(""); setFields({ confirmPassword: "The two new passwords don’t match." }); return; }
    setPending(true); setError(""); setFields({});
    try {
      await inventoryRequest("/api/account/password", { method: "POST", body: JSON.stringify({ currentPassword, newPassword }) });
      // Other sessions were ended and this one renewed; read it fresh before moving on.
      await getFreshSession();
      startNavigation(() => { router.replace("/start"); router.refresh(); });
    } catch (cause) {
      setError(messageFor(cause));
      if (cause instanceof InventoryRequestError) setFields(cause.fields);
    } finally { setPending(false); }
  }

  const hint = (name: string) => fields[name] ? <small role="alert">{fields[name]}</small> : null;
  return <form className="auth-form welcome-form" onSubmit={submit} aria-busy={busy}>
    <fieldset className="auth-fields" disabled={busy}>
      <label className="auth-label">Temporary password<input className="auth-input" type="password" name="currentPassword" required autoComplete="current-password" aria-invalid={!!fields.currentPassword} />{hint("currentPassword")}</label>
      <label className="auth-label">New password<input className="auth-input" type="password" name="newPassword" required minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} autoComplete="new-password" aria-invalid={!!fields.newPassword} /><small>At least {PASSWORD_MIN} characters. Only you will know it.</small>{hint("newPassword")}</label>
      <label className="auth-label">New password again<input className="auth-input" type="password" name="confirmPassword" required minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} autoComplete="new-password" aria-invalid={!!fields.confirmPassword} />{hint("confirmPassword")}</label>
    </fieldset>
    {error && <p role="alert" className="auth-feedback auth-error">{error}</p>}
    <button className="auth-submit" type="submit" disabled={busy}>{busy ? "Saving…" : "Save and continue"}{busy ? <PrismLoader /> : <ArrowUpRight size={18} aria-hidden="true" />}</button>
  </form>;
}
