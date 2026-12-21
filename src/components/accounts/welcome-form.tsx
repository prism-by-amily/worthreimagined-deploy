"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { PrismLoader } from "@/components/prism-loader";
import { inventoryRequest, InventoryRequestError, messageFor } from "@/components/inventory/client-api";
import type { AccountChoice, RecipientType } from "@/lib/accounts/input";
import { AddressFields, addressFrom } from "./address-fields";

export function WelcomeForm({ choice }: { choice: AccountChoice }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [navigating, startNavigation] = useTransition();
  const busy = pending || navigating;
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [recipientType, setRecipientType] = useState<RecipientType>("INDIVIDUAL");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const body = choice === "organisation"
      ? { kind: "ORGANISATION", organisationName: value("organisationName"), restaurantName: value("restaurantName"), ...addressFrom(form) }
      : recipientType === "CHARITY"
        ? { kind: "RECIPIENT", recipientType, charityName: value("charityName"), charityNumber: value("charityNumber") || null }
        : { kind: "RECIPIENT", recipientType };
    setPending(true); setError(""); setFields({});
    try {
      const result = await inventoryRequest<{ home: string }>("/api/account", { method: "POST", body: JSON.stringify(body) });
      startNavigation(() => { router.replace(result.home); router.refresh(); });
    } catch (cause) {
      setError(messageFor(cause));
      if (cause instanceof InventoryRequestError) setFields(cause.fields);
    } finally { setPending(false); }
  }

  return <form className="auth-form welcome-form" onSubmit={submit} aria-busy={busy}>
    <fieldset className="auth-fields" disabled={busy}>
      {choice === "organisation" ? <>
        <label className="auth-label">Organisation name<input className="auth-input" name="organisationName" required minLength={2} maxLength={100} autoComplete="organization" placeholder="Green Plate Ltd" /></label>
        <label className="auth-label">Restaurant name<input className="auth-input" name="restaurantName" required maxLength={100} placeholder="Green Plate, Leeds" /><small>You can add more restaurants later.</small></label>
        <AddressFields labelClass="auth-label" inputClass="auth-input" errors={fields} />
      </> : <>
        <div className="welcome-types" role="radiogroup" aria-label="Collecting for">
          {(["INDIVIDUAL", "CHARITY"] as const).map((type) => <label key={type} className="welcome-type">
            <input type="radio" name="recipientType" value={type} checked={recipientType === type} onChange={() => setRecipientType(type)} />
            <span><strong>{type === "INDIVIDUAL" ? "Myself" : "A charity"}</strong><small>{type === "INDIVIDUAL" ? "See offers open to individuals." : "See offers open to charities."}</small></span>
          </label>)}
        </div>
        {recipientType === "CHARITY" && <>
          <label className="auth-label">Charity name<input className="auth-input" name="charityName" required minLength={2} maxLength={150} autoComplete="organization" /></label>
          <label className="auth-label">Registered charity number (optional)<input className="auth-input" name="charityNumber" maxLength={20} placeholder="1234567" /></label>
        </>}
      </>}
    </fieldset>
    {error && <p role="alert" className="auth-feedback auth-error">{error}</p>}
    <button className="auth-submit" type="submit" disabled={busy}>{busy ? "Setting up…" : choice === "organisation" ? "Open my dashboard" : "See available food"}{busy ? <PrismLoader /> : <ArrowUpRight size={18} aria-hidden="true" />}</button>
  </form>;
}
