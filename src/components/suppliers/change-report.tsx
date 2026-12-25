"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { inventoryRequest, messageFor } from "@/components/inventory/client-api";
import panels from "@/components/allergens/allergens.module.css";
import type { ProductOption } from "@/lib/inventory/types";
import { MAX_CHANGE_DETAILS, MAX_CHANGED_PRODUCTS, type SuppliedProduct, type SupplierDetails } from "@/lib/suppliers/suppliers";
import styles from "./suppliers.module.css";

const products = (count: number) => `${count} ${count === 1 ? "product" : "products"}`;

export function ChangeReport({ details, onSaved, onCancel }: { details: SupplierDetails; onSaved: (message: string) => void; onCancel: () => void }) {
  const { supplier } = details;
  const [text, setText] = useState("");
  const [added, setAdded] = useState<SuppliedProduct[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SuppliedProduct[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<{ body: string; key: string } | null>(null);
  const busy = useRef(false);
  const listed = [...details.products, ...added.filter((item) => !details.products.some((product) => product.id === item.id))];
  const toggle = (id: string) => setChosen((ids) => ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]);

  async function search() {
    if (!query.trim() || searching) return;
    setSearching(true); setError("");
    try {
      const { items } = await inventoryRequest<{ items: ProductOption[] }>(`/api/products?q=${encodeURIComponent(query.trim())}`);
      setResults(items.map((item) => ({ id: item.id, name: item.name, brand: item.brand, check: item.allergenCheck?.status ?? null })));
    } catch (cause) { setError(messageFor(cause)); }
    finally { setSearching(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    if (!chosen.length) { setError("Choose the products this affects."); return; }
    const fields = { expectedLocationId: details.locationId, details: text, productIds: [...chosen].sort() }, body = JSON.stringify(fields);
    // A retry of the same report reuses its key, so it can't be recorded twice.
    if (request.current?.body !== body) request.current = { body, key: crypto.randomUUID() };
    busy.current = true; setPending(true); setError("");
    try {
      const saved = await inventoryRequest<{ products: number }>(`/api/suppliers/${supplier.id}/changes`, { method: "POST", body: JSON.stringify({ ...fields, requestKey: request.current.key }) });
      onSaved(`Report saved. ${products(saved.products)} on hold until someone reads the new label.`);
    } catch (cause) { setError(messageFor(cause)); }
    finally { busy.current = false; setPending(false); }
  }
  const extra = results?.filter((item) => !listed.some((product) => product.id === item.id)) ?? [];
  return <form className={panels.panel} aria-labelledby="supplier-change" onSubmit={(event) => void submit(event)}>
    <div><h2 id="supplier-change">Report a change</h2><p className={panels.quiet}>Use this when {supplier.name} tells you a recipe, label or allergen has changed.</p></div>
    <label className={panels.field}>What did they tell you?<textarea rows={3} minLength={3} maxLength={MAX_CHANGE_DETAILS} required autoFocus value={text} disabled={pending} placeholder="For example the new recipe has milk, from 4 January" onChange={(event) => setText(event.target.value)} /></label>
    <fieldset disabled={pending} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}><legend className={panels.field}>Which products does it affect?</legend>
      {listed.length ? <ul className={styles.products}>{listed.map((product) => <li key={product.id}><label className={styles.pick}><input type="checkbox" checked={chosen.includes(product.id)} onChange={() => toggle(product.id)} /><span><strong>{product.name}</strong><small>{[product.brand, product.check === "ON_HOLD" && "already on hold"].filter(Boolean).join(", ")}</small></span></label></li>)}</ul>
        : <p className={panels.quiet}>{supplier.name} hasn’t delivered anything to {details.locationName} yet. Find the product below.</p>}
      {details.moreProducts && <p className={panels.quiet}>Only the first {details.products.length} products are listed. Search for the others.</p>}
    </fieldset>
    <div className={panels.field}><label htmlFor="supplier-change-search">Something else? Search your whole catalogue</label>
      <div className={styles.search}><input id="supplier-change-search" type="search" value={query} maxLength={150} disabled={pending} placeholder="Product, brand or barcode" onChange={(event) => { setQuery(event.target.value); setResults(null); }} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void search(); } }} /><Button type="button" variant="outline" disabled={pending || searching || !query.trim()} onClick={() => void search()}>{searching ? "Searching…" : "Search"}</Button></div>
      <div role="status">{results && (extra.length ? <ul className={styles.products}>{extra.map((product) => <li key={product.id}><span><strong>{product.name}</strong><small>{product.brand}</small></span><button type="button" className={styles.textButton} disabled={pending} onClick={() => { setAdded((all) => [...all, product]); setChosen((ids) => [...ids, product.id]); }}>Add<span className="sr-only"> {product.name}</span></button></li>)}</ul> : <p className={panels.quiet}>{results.length ? "Already in the list above." : "No products match."}</p>)}</div></div>
    <div className={styles.notice}><p><strong>These products go on allergen hold at every restaurant.</strong> Offers of them are hidden straight away, even if another supplier delivered the food.</p><p>The kitchen sees a warning but can still use it. If the food isn’t safe, quarantine it too.</p></div>
    {error && <p className={panels.error} role="alert">{error}</p>}
    <div className={panels.actions}><Button type="submit" className={panels.danger} disabled={pending || chosen.length > MAX_CHANGED_PRODUCTS}>{pending ? "Saving…" : chosen.length ? `Put ${products(chosen.length)} on hold` : "Put on hold"}</Button><Button type="button" variant="outline" disabled={pending} onClick={onCancel}>Cancel</Button></div>
    {chosen.length > MAX_CHANGED_PRODUCTS && <p className={panels.quiet}>Choose up to {MAX_CHANGED_PRODUCTS} products at a time.</p>}
  </form>;
}
