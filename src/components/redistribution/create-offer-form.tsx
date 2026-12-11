"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { Temporal } from "@js-temporal/polyfill";
import { ArrowRight, Package, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StockActionSummary } from "@/components/expiry/stock-action-summary";
import { inventoryRequest, messageFor } from "@/components/inventory/client-api";
import { Decimal } from "@/lib/inventory/quantities";
import { localReceivedAt } from "@/lib/inventory/deadlines";
import { stockDate, stockQuantity } from "@/lib/inventory/listing";
import { audienceLabels, offerUnit, type CandidateListing, type OfferMode } from "@/lib/redistribution/offers";
import styles from "./redistribution.module.css";

export function CreateOfferForm({ initial, initialPlanId, locationId, onCreate, onCancel, onPending }: {
  initial: CandidateListing; initialPlanId?: string; locationId: string; onCreate: () => void; onCancel: () => void; onPending: (pending: boolean) => void;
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
    <p className={styles.formIntro}>Choose stock planned for redistribution and arrange its collection.</p>
    <div className={styles.candidateSearch}><label className={styles.field}>Find a planned batch<input type="search" value={query} maxLength={150} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void search(); } }} placeholder="Product or batch" disabled={pending} /></label><Button type="button" variant="outline" onClick={() => void search()} disabled={pending || searching}><Search size={16} aria-hidden="true" />{searching ? "Loading…" : "Search"}</Button></div>
    {result.pages > 1 && <div className={styles.candidatePages}><Button type="button" variant="outline" disabled={pending || searching || result.page === 1} onClick={() => void search(result.page - 1)}>Previous</Button><span>Page {result.page} of {result.pages}</span><Button type="button" variant="outline" disabled={pending || searching || result.page === result.pages} onClick={() => void search(result.page + 1)}>Next</Button></div>}
    <label className={styles.field}>Planned product / batch<select value={planId} onChange={(event) => { setPlanId(event.target.value); setError(""); }} disabled={pending || searching || !result.items.length}>
      {!result.items.length && <option value="">No redistribution plans found</option>}
      {result.items.map((item) => <option key={item.plan.id} value={item.plan.id}>{item.name} · {item.batchLabel} · {stockQuantity(item.available, item.unit)}{item.blocked ? " · Needs attention" : " available"}</option>)}
    </select></label>
    {stock ? <>
      <div className={styles.stockPreview}><span className={styles.itemIcon}><Package size={21} aria-hidden="true" /></span><div><strong>{stock.name}</strong><p>Batch {stock.batchLabel} · {stock.dateType === "USE_BY" ? "Use-by" : "Best-before"} {stockDate(stock.printedDate, result.timeZone)}</p><p>{stock.allergens}</p><div className={styles.productPlan}><StockActionSummary plan={stock.plan} unit={stock.unit} timeZone={result.timeZone} /></div></div></div>
      {stock.blocked && <p className={styles.formError}>{stock.blocked} <Link href={`/expiry-management?${new URLSearchParams({ q: stock.batchCode })}`}>Review plan →</Link></p>}
      <fieldset className={styles.offerFields} disabled={pending || searching || Boolean(stock.blocked)} key={stock.plan.id}>
        <div className={styles.fieldGrid}>
          <label className={styles.field}>Quantity ({unit.label})<input name="quantity" type="number" min={increment} step={increment} max={available} defaultValue={suggested} required /><span className={styles.fieldHint}>{stockQuantity(stock.available, stock.unit)} available for offers{stock.quantityPerContainer ? ` · Whole ${stockQuantity(stock.quantityPerContainer, stock.unit)} containers` : ""}</span></label>
          <label className={styles.field}>Available to<select name="audience" defaultValue="EVERYONE">{Object.entries(audienceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        </div>
        <fieldset className={styles.modeField}><legend>Offer type</legend><div className={styles.modeChoices}>
          <label><input type="radio" name="mode" checked={mode === "DONATION"} onChange={() => setMode("DONATION")} /><span><strong>Donation</strong><small>Free to collect</small></span></label>
          <label><input type="radio" name="mode" checked={mode === "SALE"} onChange={() => setMode("SALE")} /><span><strong>Discounted sale</strong><small>Price per {unit.label}</small></span></label>
        </div></fieldset>
        {mode === "SALE" && <label className={styles.field}>Price per {unit.label} ({result.currency})<input name="price" type="number" min="0.01" max="10000" step="0.01" required placeholder="e.g. 1.50" /></label>}
        <fieldset className={styles.collectionFields}><legend>Collection window ({result.timeZone})</legend><div className={styles.fieldGrid}>
          <label className={styles.field}>From<input name="collectionStart" type="datetime-local" required defaultValue={local(new Date(start).toISOString())} /></label>
          <label className={styles.field}>Until<input name="collectionEnd" type="datetime-local" required defaultValue={local(new Date(Math.min(start + 3_600_000, Date.parse(stock.plan.dueAt))).toISOString())} /></label>
        </div><p className={styles.fieldHint}>Collect by {stockDate(stock.plan.dueAt, result.timeZone, true)} at the supplying restaurant.</p></fieldset>
        <label className={styles.field}>Collection notes<textarea name="notes" rows={2} maxLength={1000} defaultValue={stock.plan.notes} placeholder="Collection point, packaging or transport instructions…" /></label>
      </fieldset>
      <p className={styles.formNotice}>This saves an offer for your restaurant. Arrange the recipient and collection; stock stays recorded until handover is recorded separately.</p>
    </> : <p className={styles.formIntro}>Plan a redistribution action in <Link href="/expiry-management">Expiry Management</Link> to make stock available here.</p>}
    {error && <p className={styles.formError} role="alert">{error}</p>}
    <div className={styles.formActions}><Button type="button" variant="outline" onClick={onCancel} disabled={pending}>Cancel</Button><Button type="submit" disabled={pending || searching || !stock || Boolean(stock.blocked)}>{pending ? "Creating…" : "Create offer"}<ArrowRight size={16} aria-hidden="true" /></Button></div>
  </form>;
}
