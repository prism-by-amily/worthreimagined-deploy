"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { Temporal } from "@js-temporal/polyfill";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IngredientIllustration } from "@/components/stock/ingredient-illustration";
import outlook from "@/components/stock/outlook.module.css";
import { inventoryRequest, messageFor } from "@/components/inventory/client-api";
import { Decimal } from "@/lib/inventory/quantities";
import { localReceivedAt } from "@/lib/inventory/deadlines";
import { stockDate, stockQuantity } from "@/lib/inventory/listing";
import { audienceLabels, offerUnit, type CandidateListing, type OfferMode } from "@/lib/redistribution/offers";
import { AllergenLine } from "@/components/allergens/allergen-line";
import { allergenBlock, productAllergensHref } from "@/lib/allergens/allergens";
import styles from "./redistribution.module.css";

export function CreateOfferForm({ initial, initialPlanId, locationId, onCreate, onPending }: {
  initial: CandidateListing; initialPlanId?: string; locationId: string; onCreate: () => void; onPending: (pending: boolean) => void;
}) {
  const [result, setResult] = useState(initial);
  const [planId, setPlanId] = useState(initialPlanId ?? initial.items.find((item) => !item.blocked)?.plan.id ?? initial.items[0]?.plan.id ?? "");
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<OfferMode>("DONATION");
  const [pending, setPending] = useState(false);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<{ body: string; key: string } | null>(null);
  const busy = useRef(false);
  const stock = result.items.find((item) => item.plan.id === planId);
  const unit = offerUnit(stock?.unit ?? "EACH");
  const available = stock ? new Decimal(stock.available).div(unit.factor).toFixed() : "0";
  const increment = stock?.quantityPerContainer ? new Decimal(stock.quantityPerContainer).div(unit.factor).toFixed() : stock?.unit === "EACH" ? "1" : "0.000001";
  const suggested = stock ? new Decimal(available).div(increment).floor().mul(increment).toFixed() : "0";
  const local = (value: string) => Temporal.Instant.from(value).toZonedDateTimeISO(result.timeZone).toPlainDateTime().toString({ smallestUnit: "minute" });
  const [start] = useState(() => Math.ceil((Date.now() + 120_000) / 60_000) * 60_000);
  async function search(page = 1) {
    if (busy.current || searching) return;
    setSearching(true); setError("");
    try {
      const next = await inventoryRequest<CandidateListing>(`/api/redistribution/candidates?${new URLSearchParams({ q: query, page: String(page) })}`);
      if (next.locationId !== locationId) throw new Error("The restaurant changed. Reopen Create offer.");
      setResult(next); setPlanId(next.items.find((item) => !item.blocked)?.plan.id ?? next.items[0]?.plan.id ?? "");
    } catch (cause) { setError(messageFor(cause)); }
    finally { setSearching(false); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!stock || busy.current || searching) return;
    setError("");
    try {
      const data = new FormData(event.currentTarget);
      const price = String(data.get("price") ?? "0");
      if (mode === "SALE" && !/^\d+(?:\.\d{1,2})?$/.test(price)) throw new Error("Use at most two decimal places for the price.");
      const fields = { expectedLocationId: locationId, planId: stock.plan.id, expectedRevision: stock.plan.revision,
        quantity: new Decimal(String(data.get("quantity"))).mul(unit.factor).toFixed(), mode, audience: String(data.get("audience")),
        priceMinor: mode === "DONATION" ? 0 : new Decimal(price).mul(100).toNumber(),
        collectionStart: localReceivedAt(String(data.get("collectionStart")), result.timeZone), collectionEnd: localReceivedAt(String(data.get("collectionEnd")), result.timeZone), notes: String(data.get("notes") ?? ""),
      };
      const body = JSON.stringify(fields);
      if (request.current?.body !== body) request.current = { body, key: crypto.randomUUID() };
      busy.current = true; setPending(true); onPending(true);
      await inventoryRequest("/api/redistribution/offers", { method: "POST", body: JSON.stringify({ ...fields, requestKey: request.current.key }) });
      onCreate();
    } catch (cause) { setError(messageFor(cause)); }
    finally { busy.current = false; setPending(false); onPending(false); }
  }
  return <form onSubmit={submit} className={styles.form}>
    {(initial.pages > 1 || query) && <div className={styles.find}><label>Find planned food<input type="search" value={query} maxLength={150} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void search(); } }} placeholder="Product or batch" disabled={pending} /></label><Button type="button" variant="outline" onClick={() => void search()} disabled={pending || searching}><Search size={16} aria-hidden="true" />{searching ? "Loading…" : "Search"}</Button></div>}
    {result.pages > 1 && <div className={styles.pages}><Button type="button" variant="outline" disabled={pending || searching || result.page === 1} onClick={() => void search(result.page - 1)}>Previous</Button><span>Page {result.page} of {result.pages}</span><Button type="button" variant="outline" disabled={pending || searching || result.page === result.pages} onClick={() => void search(result.page + 1)}>Next</Button></div>}
    <label>Planned food<select value={planId} onChange={(event) => { setPlanId(event.target.value); setError(""); }} disabled={pending || searching || !result.items.length}>
      {!result.items.length && <option value="">No planned food found</option>}
      {result.items.map((item) => <option key={item.plan.id} value={item.plan.id}>{item.name}, batch {item.batchLabel} ({item.blocked ? "can’t be offered yet" : `${stockQuantity(item.available, item.unit)} left`})</option>)}
    </select></label>
    {stock ? <>
      <div className={styles.stock}><span className={outlook.art}><IngredientIllustration name={stock.name} /></span><div><strong>{stock.name}</strong><p>{stock.dateType === "USE_BY" ? "Use-by" : stock.dateType === "BEST_BEFORE" ? "Best-before" : "Printed date"} {stock.dateType === "NOT_APPLICABLE" ? "not applicable" : stockDate(stock.printedDate, result.timeZone)}</p>{stock.allergens.label && <p><AllergenLine label={stock.allergens.label} /></p>}</div></div>
      {stock.blocked ? <div className={styles.verdict} data-tone="warn"><strong>Can’t be offered yet</strong><p>{stock.blocked}</p>{stock.blocked === allergenBlock(stock.allergens) ? <Link href={productAllergensHref(stock.productId)}>Check allergens</Link> : <Link href={`/expiry-management?${new URLSearchParams({ q: stock.batchCode })}`}>See its plan in Expiry Management</Link>}</div>
      : <fieldset className={styles.fields} disabled={pending || searching} key={stock.plan.id}>
        <fieldset className={styles.modes}><legend>How do you want to offer it?</legend>
          <label><input type="radio" name="mode" checked={mode === "DONATION"} onChange={() => setMode("DONATION")} /><span><strong>Donation</strong><small>Free to collect</small></span></label>
          <label><input type="radio" name="mode" checked={mode === "SALE"} onChange={() => setMode("SALE")} /><span><strong>Discounted sale</strong><small>Price per {unit.label}</small></span></label>
        </fieldset>
        {mode === "SALE" && <label className={styles.full}>Price per {unit.label} ({result.currency})<input name="price" type="number" min="0.01" max="10000" step="0.01" required placeholder="For example 1.50" /></label>}
        <label>Amount ({unit.label})<input name="quantity" type="number" min={increment} step={increment} max={available} defaultValue={suggested} required /><small>{stockQuantity(stock.available, stock.unit)} left to offer{stock.quantityPerContainer ? `, in whole ${stockQuantity(stock.quantityPerContainer, stock.unit)} containers` : ""}</small></label>
        <label>Open to<select name="audience" defaultValue="EVERYONE">{Object.entries(audienceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Collect from<input name="collectionStart" type="datetime-local" required defaultValue={local(new Date(start).toISOString())} /></label>
        <label>Collect until<input name="collectionEnd" type="datetime-local" required defaultValue={local(new Date(Math.min(start + 3_600_000, Date.parse(stock.plan.dueAt))).toISOString())} /></label>
        <p className={`${styles.fine} ${styles.full}`}>The plan ends {stockDate(stock.plan.dueAt, result.timeZone, true)}, so collection must finish by then ({result.timeZone}).</p>
        <label className={styles.full}>Collection notes<textarea name="notes" rows={3} maxLength={1000} defaultValue={stock.plan.notes} placeholder="Collection point, packaging or transport" /></label>
      </fieldset>}
    </> : <p className={styles.fine}>{query ? "No planned food matches. Try another search." : <>Choose redistribution for a batch in <Link href="/expiry-management">Expiry Management</Link> first.</>}</p>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    {stock && !stock.blocked && <><p className={styles.fine}>Saving doesn’t contact anyone or change your stock. You still arrange the recipient, the safety checks and the handover.</p>
      <Button type="submit" className={styles.save} disabled={pending || searching}>{pending ? "Saving…" : "Save offer"}</Button></>}
  </form>;
}
