"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { CreateOrganisation } from "@/components/dashboard-controls";
import type { InventoryBootstrap, StorageOption, StorageType } from "@/lib/inventory/types";
import { inventoryRequest, messageFor } from "./client-api";
import styles from "./stock-form.module.css";
import { AddressFields, addressFrom } from "@/components/accounts/address-fields";

export function LocationSetup({ bootstrap, onCreated }: { bootstrap: InventoryBootstrap; onCreated?: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const manageable = bootstrap.organisations.filter((o) => o.role === "OWNER" || o.role === "ADMIN");
  const [organisationId, setOrganisationId] = useState(manageable[0]?.id ?? "");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const address = addressFrom(new FormData(event.currentTarget));
    try {
      const result = await inventoryRequest<{ location: { id: string } }>("/api/restaurant-locations", { method: "POST", body: JSON.stringify({ organisationId: organisationId || manageable[0]?.id, name, country: "GB", timeZone: "Europe/London", currency: "GBP", ...address }) });
      await inventoryRequest("/api/active-location", { method: "PUT", body: JSON.stringify({ locationId: result.location.id }) });
      router.refresh(); onCreated?.();
    } catch (cause) { setError(messageFor(cause)); }
    finally { setBusy(false); }
  }

  if (!bootstrap.available) return <div className={styles.setup}><p className={styles.notice}>Stock registration is awaiting database activation. Your existing dashboard remains available.</p></div>;
  if (!bootstrap.organisations.length) return <div className={styles.setup}><h3>Start with your organisation</h3><p className={styles.hint}>Create an organisation before adding a restaurant and registering stock.</p><CreateOrganisation hasOrganisations={false} /></div>;
  if (!manageable.length) return <div className={styles.setup}><p className={styles.notice}>Ask an organisation owner or admin to create your restaurant location and assign you access.</p></div>;

  return <div className={styles.setup}><h3>Create a restaurant location</h3><p className={styles.hint}>Stock, delivery records and dashboard summaries are kept separate for each restaurant.</p>
    <form onSubmit={submit} aria-busy={busy}>
      <label className={styles.field}>Organisation<select required value={organisationId || manageable[0]?.id || ""} disabled={busy} onChange={(event) => setOrganisationId(event.target.value)}>{manageable.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
      <label className={styles.field}>Restaurant name<input required maxLength={100} value={name} disabled={busy} onChange={(event) => setName(event.target.value)} autoComplete="off" /></label>
      {/* Charities and individuals collect offered food from this address. */}
      <fieldset disabled={busy} className={styles.addressFields}><AddressFields labelClass={styles.field} /></fieldset>
      <p className={styles.hint}>United Kingdom · Europe/London · GBP</p>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <Button type="submit" disabled={busy}>{busy ? "Creating restaurant…" : "Create restaurant"}</Button>
    </form>
  </div>;
}

export function StorageSetup({ onCreated, disabled = false }: { onCreated: (storage: StorageOption) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState<StorageType>("AMBIENT");
  const [quarantine, setQuarantine] = useState(false);
  async function create() {
    setBusy(true); setError("");
    try {
      const result = await inventoryRequest<{ storage: StorageOption }>("/api/storage-locations", { method: "POST", body: JSON.stringify({ name, type, quarantine }) });
      onCreated(result.storage); setName(""); setOpen(false);
    } catch (cause) { setError(messageFor(cause)); }
    finally { setBusy(false); }
  }
  return <div className={styles.tools}>
    <Button type="button" variant="outline" disabled={disabled || busy} onClick={() => setOpen(!open)} aria-expanded={open}>{open ? "Close storage setup" : "Add storage location"}</Button>
    {open && <div className={styles.subsection}><h4>New storage location</h4><div className={styles.grid}>
      <label className={styles.field}>Storage name<input value={name} maxLength={100} onChange={(event) => setName(event.target.value)} disabled={busy || disabled} /></label>
      <label className={styles.field}>Storage type<select value={type} onChange={(event) => setType(event.target.value as StorageType)} disabled={busy || disabled}><option value="AMBIENT">Ambient</option><option value="CHILLED">Chilled</option><option value="FROZEN">Frozen</option></select></label>
      <div className={styles.inline}><label><input type="checkbox" checked={quarantine} onChange={(event) => setQuarantine(event.target.checked)} disabled={busy || disabled} />Quarantine area</label></div>
    </div>{error && <p className={styles.error} role="alert">{error}</p>}<Button type="button" disabled={!name.trim() || busy || disabled} onClick={create}>{busy ? "Creating…" : "Create storage location"}</Button></div>}
  </div>;
}
