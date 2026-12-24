"use client";

import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ReferenceOrDraft, SupplierDraft } from "@/lib/inventory/types";
import { inventoryRequest, messageFor } from "./client-api";
import styles from "./stock-form.module.css";

type SupplierOption = SupplierDraft & { id: string };
type SimilarSupplier = SupplierOption & { archived: boolean };
const emptySupplier = (): SupplierDraft => ({ name: "", accountReference: null, email: null, phone: null });

export function SupplierPicker({ value, onChange, disabled, selectionError }: { value: ReferenceOrDraft<SupplierDraft> | null; onChange: (value: ReferenceOrDraft<SupplierDraft> | null) => void; disabled: boolean; selectionError?: string }) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SupplierOption[]>([]);
  const [selected, setSelected] = useState<SupplierOption | null>(null);
  const [searched, setSearched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [similar, setSimilar] = useState<{ name: string; items: SimilarSupplier[] }>({ name: "", items: [] });
  const draft = value && "draft" in value ? value.draft : null;
  const draftName = draft?.name.trim() ?? "", match = similar.name === draftName ? similar.items[0] : undefined;
  useEffect(() => {
    if (!draftName) return;
    let current = true;
    // Only a hint: saving still works if this check can't be made.
    const timer = window.setTimeout(() => { inventoryRequest<{ items: SimilarSupplier[] }>(`/api/suppliers?similar=${encodeURIComponent(draftName)}`).then(({ items }) => { if (current) setSimilar({ name: draftName, items }); }, () => {}); }, 300);
    return () => { current = false; window.clearTimeout(timer); };
  }, [draftName]);
  async function search() {
    setBusy(true); setError("");
    try { const data = await inventoryRequest<{ items: SupplierOption[] }>(`/api/suppliers?q=${encodeURIComponent(query)}`); setResults(data.items); setSearched(true); }
    catch (cause) { setError(messageFor(cause)); }
    finally { setBusy(false); }
  }
  function update(key: keyof SupplierDraft, text: string) { if (draft) onChange({ draft: { ...draft, [key]: key === "name" ? text : text || null } }); }
  return <div className={styles.wide} data-stock-supplier data-invalid={Boolean(selectionError)}>
    <div className={styles.inline}><Button type="button" variant="outline" disabled={disabled} onClick={() => { onChange(null); setSelected(null); }}>Find supplier</Button><Button type="button" variant="outline" disabled={disabled} onClick={() => { onChange({ draft: emptySupplier() }); setSelected(null); }}>New supplier</Button></div>
    {draft ? <div className={styles.subsection}><h4>New supplier</h4><div className={styles.grid}>
      <label className={styles.field}>Supplier name<input required value={draft.name} maxLength={150} disabled={disabled} onChange={(event) => update("name", event.target.value)} /></label>
      <label className={styles.field}>Account reference<input value={draft.accountReference ?? ""} maxLength={100} disabled={disabled} onChange={(event) => update("accountReference", event.target.value)} /></label>
      <label className={styles.field}>Email<input type="email" value={draft.email ?? ""} maxLength={254} disabled={disabled} onChange={(event) => update("email", event.target.value)} /></label>
      <label className={styles.field}>Phone<input type="tel" value={draft.phone ?? ""} maxLength={40} disabled={disabled} onChange={(event) => update("phone", event.target.value)} /></label>
    </div><div role="status">{match && <p className={styles.hint}><strong>{match.name}</strong> {match.archived ? "is archived. A manager can restore it on the Suppliers page." : "is already a supplier."}</p>}</div>
      {match && !match.archived && <Button type="button" variant="outline" disabled={disabled} onClick={() => { setSelected(match); onChange({ id: match.id }); }}>Use {match.name}</Button>}
      <p className={styles.hint}>This supplier will be created with the stock registration.</p></div>
      : selected ? <div className={styles.selected}><div><strong>{selected.name}</strong><p className={styles.hint}>{selected.accountReference || "Existing supplier"}</p></div><Button type="button" variant="outline" disabled={disabled} onClick={() => { setSelected(null); onChange(null); }}>Change</Button></div>
      : <div className={styles.subsection}><label className={styles.field}>Search suppliers<input value={query} aria-invalid={selectionError ? true : undefined} aria-describedby={selectionError ? `${id}-error` : undefined} maxLength={150} disabled={disabled || busy} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void search(); } }} /></label>{selectionError && <p id={`${id}-error`} className={styles.fieldError}>{selectionError}</p>}<Button type="button" variant="outline" disabled={disabled || busy} onClick={search}>{busy ? "Searching…" : "Search suppliers"}</Button>
        {results.length > 0 && <ul className={styles.results}>{results.map((supplier) => <li key={supplier.id}><button type="button" disabled={disabled} onClick={() => { setSelected(supplier); onChange({ id: supplier.id }); }}>{supplier.name}{supplier.accountReference && <small>{supplier.accountReference}</small>}</button></li>)}</ul>}
        {searched && results.length === 0 && <p className={styles.hint}>No matching suppliers. You can register a new supplier.</p>}
      </div>}
    {error && <p className={styles.error} role="alert">{error}</p>}
  </div>;
}
