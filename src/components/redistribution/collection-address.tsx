"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { MapPin, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AddressFields, addressFrom } from "@/components/accounts/address-fields";
import { inventoryRequest, InventoryRequestError, messageFor } from "@/components/inventory/client-api";
import type { CollectionAddress as Address } from "@/lib/accounts/input";
import styles from "./redistribution.module.css";

/** Where people collect from. Without it, this restaurant's offers stay hidden from charities and individuals. */
export function CollectionAddress({ locationId, address, canManage }: { locationId: string; address: Address | null; canManage: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const busy = pending || refreshing;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true); setError(""); setFields({});
    try {
      await inventoryRequest(`/api/restaurant-locations/${locationId}/address`, { method: "PUT", body: JSON.stringify(addressFrom(new FormData(event.currentTarget))) });
      setEditing(false); startRefresh(() => router.refresh());
    } catch (cause) { setError(messageFor(cause)); if (cause instanceof InventoryRequestError) setFields(cause.fields); }
    finally { setPending(false); }
  }

  if (editing) return <section className={styles.address} aria-labelledby="collection-address-title">
    <h2 id="collection-address-title">Collection address</h2>
    <p>Shown on your offers to charities and individuals.</p>
    <form className={`${styles.form} ${styles.addressForm}`} onSubmit={save} aria-busy={busy}>
      <fieldset disabled={busy}><AddressFields defaults={address} errors={fields} /></fieldset>
      {error && <p role="alert" className={styles.addressError}>{error}</p>}
      <div className={styles.addressActions}><Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save address"}</Button><Button type="button" variant="outline" disabled={busy} onClick={() => setEditing(false)}>Cancel</Button></div>
    </form>
  </section>;

  if (!address) return <section className={`${styles.address} ${styles.addressMissing}`} aria-label="Collection address">
    <TriangleAlert size={18} aria-hidden="true" />
    <p><strong>Charities and individuals can’t see your offers yet.</strong> {canManage ? "Add the address they collect from." : "Ask an owner or admin to add a collection address."}</p>
    {canManage && <Button type="button" onClick={() => setEditing(true)}>Add address</Button>}
  </section>;

  return <p className={styles.addressLine}><MapPin size={15} aria-hidden="true" /><span>Collection from {address.addressLine1}{address.addressLine2 ? `, ${address.addressLine2}` : ""}, {address.town} {address.postcode}</span>{canManage && <button type="button" onClick={() => setEditing(true)}>Change</button>}</p>;
}
