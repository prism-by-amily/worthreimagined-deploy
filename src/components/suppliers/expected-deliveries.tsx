"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { inventoryRequest, messageFor } from "@/components/inventory/client-api";
import panels from "@/components/allergens/allergens.module.css";
import { localNow, localReceivedAt } from "@/lib/inventory/deadlines";
import { dueWords, expectedInputs, type ExpectedDelivery } from "@/lib/suppliers/expected";
import { supplierPageHref } from "@/lib/suppliers/suppliers";
import { supplierLabel, useSupplierOptions } from "./supplier-options";
import styles from "./suppliers.module.css";

const SHORT_LIST = 5;
type Props = {
  items: ExpectedDelivery[]; locationId: string; locationName: string; timeZone: string;
  /** When the server read the list, so "Today" and "late" are the same there and in the browser. */
  now: string;
  /** Set on one supplier's page: only their deliveries are listed and added. */
  supplier?: { id: string; name: string; archived: boolean };
};

export function ExpectedDeliveries({ items, locationId, locationName, timeZone, now, supplier }: Props) {
  const router = useRouter();
  const [form, setForm] = useState<{ delivery: ExpectedDelivery | null } | null>(null);
  const [saved, setSaved] = useState("");
  const [all, setAll] = useState(false);
  if (supplier?.archived && !items.length) return null;
  const shown = all ? items : items.slice(0, SHORT_LIST);
  const close = () => setForm(null);
  return <section className={panels.panel} aria-labelledby="expected-deliveries">
    <div className={panels.head}><div><h2 id="expected-deliveries">Expected deliveries</h2><p className={panels.quiet}>To {locationName}. Each one closes when its delivery is added to stock.</p></div>
      {!supplier?.archived && <span className={panels.actions}><Button type="button" variant="outline" onClick={() => { setSaved(""); setForm({ delivery: null }); }}>Add expected delivery</Button></span>}</div>
    <div role="status" className={styles.status}>{saved && <p className={panels.saved}>{saved}</p>}</div>
    {items.length ? <ul className={styles.expected}>{shown.map((delivery) => { const due = dueWords(delivery.expectedAt, timeZone, now); return <li key={delivery.id}>
      <span><strong>{due.text}</strong>{due.late && <small className={styles.late}>Late, or not added yet</small>}</span>
      {!supplier && <Link href={supplierPageHref(delivery.supplierId)}>{delivery.supplier}</Link>}
      <button type="button" className={styles.textButton} onClick={() => { setSaved(""); setForm({ delivery }); }}>Change<span className="sr-only"> {delivery.supplier}, {due.text}</span></button>
    </li>; })}</ul> : <p className={panels.quiet}>None planned. Add one so the kitchen knows who is coming and when.</p>}
    {items.length > SHORT_LIST && <button type="button" className={styles.textButton} aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${items.length}`}</button>}
    <Dialog id="expected-delivery" title={form?.delivery ? "Change expected delivery" : "Add expected delivery"} className={styles.dialog} open={form !== null} onClose={close}>
      {form && <ExpectedForm delivery={form.delivery} supplier={supplier} locationId={locationId} timeZone={timeZone} onCancel={close} onSaved={(message) => { close(); setSaved(message); router.refresh(); }} />}
    </Dialog>
  </section>;
}

function ExpectedForm({ delivery, supplier, locationId, timeZone, onSaved, onCancel }: Pick<Props, "supplier" | "locationId" | "timeZone"> & { delivery: ExpectedDelivery | null; onSaved: (message: string) => void; onCancel: () => void }) {
  const suppliers = useSupplierOptions(locationId);
  const [supplierId, setSupplierId] = useState(delivery?.supplierId ?? supplier?.id ?? "");
  const [when, setWhen] = useState(delivery ? expectedInputs(delivery.expectedAt, timeZone) : { date: "", time: "" });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const sent = useRef({ content: "", key: "" });
  // The delivery's own supplier stays listed, even if it was archived since.
  const known = suppliers.items ?? [], current = delivery && !known.some(({ id }) => id === delivery.supplierId) ? [{ id: delivery.supplierId, name: delivery.supplier, accountReference: null }] : [];
  const options = [...current, ...known], none = suppliers.items !== null && !options.length;

  async function save(request: () => { path: string; method: "POST" | "PATCH"; body: Record<string, unknown> }, message: string) {
    if (busy.current) return;
    busy.current = true; setPending(true); setError("");
    try { const { path, method, body } = request(); await inventoryRequest(path, { method, body: JSON.stringify(body) }); onSaved(message); }
    catch (cause) { setError(messageFor(cause)); }
    finally { busy.current = false; setPending(false); }
  }
  const change = (body: Record<string, unknown>) => ({ path: `/api/expected-deliveries/${delivery!.id}`, method: "PATCH" as const, body: { expectedLocationId: locationId, expectedRevision: delivery!.revision, ...body } });
  function submit(event: FormEvent) {
    event.preventDefault();
    void save(() => {
      const plan = { supplierId, expectedAt: localReceivedAt(`${when.date}T${when.time}`, timeZone) };
      if (delivery) return change({ action: "EDIT", ...plan });
      // Sending the same details again after a lost reply reuses the key, so it can't add a second one.
      const content = JSON.stringify(plan);
      if (sent.current.content !== content) sent.current = { content, key: crypto.randomUUID() };
      return { path: "/api/expected-deliveries", method: "POST", body: { expectedLocationId: locationId, requestKey: sent.current.key, ...plan } };
    }, delivery ? "Expected delivery changed." : "Expected delivery added.");
  }
  return <form className={styles.form} onSubmit={submit}>
    {supplier && !delivery ? <p>From <strong>{supplier.name}</strong></p> : <label className={`${panels.field} ${styles.choose}`}>Supplier<select required value={supplierId} disabled={pending || none} onChange={(event) => setSupplierId(event.target.value)}>
      <option value="" disabled>{suppliers.items || suppliers.error ? "Choose a supplier" : "Loading suppliers…"}</option>{options.map((option) => <option key={option.id} value={option.id}>{supplierLabel(option)}</option>)}</select>
      {none && <small>Add a supplier first, then plan their delivery.</small>}</label>}
    <div className={styles.when}>
      <label className={panels.field}>Date<input type="date" required value={when.date} min={localNow(timeZone).slice(0, 10)} disabled={pending} onChange={(event) => setWhen({ ...when, date: event.target.value })} /></label>
      <label className={panels.field}>Time<input type="time" required value={when.time} disabled={pending} onChange={(event) => setWhen({ ...when, time: event.target.value })} /></label>
    </div>
    <div role="alert">{(error || suppliers.error && !supplier) && <p className={panels.error}>{error || suppliers.error}</p>}</div>
    <div className={panels.actions}><Button type="submit" disabled={pending}>{pending ? "Saving…" : delivery ? "Save" : "Add"}</Button><Button type="button" variant="outline" disabled={pending} onClick={onCancel}>Cancel</Button></div>
    {delivery && <div className={styles.close}><p className={panels.quiet}>Adding the delivery to stock closes this for you. If it was already added, or isn’t coming, close it here.</p><div className={styles.buttons}>
      <button type="button" className={styles.textButton} disabled={pending} onClick={() => void save(() => change({ action: "ARRIVED" }), "Marked as arrived. This doesn’t add any stock.")}>Mark as arrived</button>
      <button type="button" className={styles.textButton} disabled={pending} onClick={() => void save(() => change({ action: "CANCEL" }), "Expected delivery removed.")}>Remove</button></div></div>}
  </form>;
}
