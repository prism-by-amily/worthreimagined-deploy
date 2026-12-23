"use client";

import { useEffect, useState } from "react";
import { ArrowRight, ChevronRight, RefreshCw } from "lucide-react";
import { inventoryRequest, messageFor } from "@/components/inventory/client-api";
import type { CheckSummary, Options, Paged, ProductOption } from "@/lib/stock/views";
import { dateTime, Pagination } from "./shared";
import { HistoryRowsSkeleton } from "./stock-skeletons";
import shared from "./stock.module.css";
import styles from "./stock-check.module.css";

export type HistoryStatus = "" | CheckSummary["status"];
export const statusLabels = { DRAFT: "Counting", SUBMITTED: "Awaiting approval", APPROVED: "Approved", CANCELLED: "Cancelled" } as const;
const filters: { value: HistoryStatus; label: string }[] = [
  { value: "", label: "All" }, { value: "DRAFT", label: "Counting" }, { value: "SUBMITTED", label: "Awaiting approval" },
  { value: "APPROVED", label: "Approved" }, { value: "CANCELLED", label: "Cancelled" },
];

export function StatusBadge({ status }: { status: CheckSummary["status"] }) {
  return <span className={styles.status} data-status={status}>{statusLabels[status]}</span>;
}

function ingredientTitle({ productNames, productIds }: CheckSummary) {
  if (!productNames.length) return `${productIds.length} ${productIds.length === 1 ? "ingredient" : "ingredients"}`;
  const more = productIds.length - Math.min(2, productNames.length);
  return `${productNames.slice(0, 2).join(", ")}${more > 0 ? ` + ${more} more` : ""}`;
}

/** Unfinished work comes first; nothing is shown when everything is closed. */
export function OpenChecks({ checks, options, busy, onOpen }: { checks: CheckSummary[]; options: Options; busy: boolean; onOpen: (id: string) => void }) {
  if (!checks.length) return null;
  return <section aria-labelledby="open-checks-title" className={styles.open}>
    <h2 id="open-checks-title">Unfinished checks</h2>
    <div className={styles.openGrid}>{checks.map(check => {
      const submitted = check.status === "SUBMITTED";
      const action = submitted ? options.canManage ? "Review and approve" : "View counts" : options.canWrite ? "Continue counting" : "View counts";
      return <article key={check.id} className={styles.openCard}>
        <div className={styles.openHead}><h3>{ingredientTitle(check)}</h3><StatusBadge status={check.status} /></div>
        <p>{submitted ? "Submitted" : "Started"} {dateTime(submitted ? check.submittedAt : check.createdAt, options.timeZone)}</p>
        <div className={styles.openFoot}>
          <span>{check.countedRows} of {check.rowCount} counted</span>
          <button type="button" className={shared.button} disabled={busy} aria-label={`${action}: ${ingredientTitle(check)}`} onClick={() => onOpen(check.id)}>{action}<ArrowRight size={16} aria-hidden="true" /></button>
        </div>
      </article>;
    })}</div>
  </section>;
}

export function CheckHistory({ checks, status, timeZone, busy, failed, onOpen, onShow }: {
  checks: Paged<CheckSummary> | null; status: HistoryStatus; timeZone: string; busy: boolean; failed: boolean;
  onOpen: (id: string) => void; onShow: (page: number, status: HistoryStatus) => void;
}) {
  return <section className={shared.panel} aria-labelledby="check-history-title">
    <div className={styles.historyHead}>
      <h2 id="check-history-title">Check history</h2>
      <button type="button" className={styles.quiet} disabled={busy} onClick={() => onShow(checks?.page ?? 1, status)}><RefreshCw size={14} aria-hidden="true" />Refresh</button>
    </div>
    <div className={styles.segments} role="group" aria-label="Filter check history">{filters.map(filter =>
      <button key={filter.label} type="button" aria-pressed={status === filter.value} disabled={busy} onClick={() => onShow(1, filter.value)}>{filter.label}</button>)}</div>
    {!checks ? failed ? <p className={styles.empty}>Stock checks couldn’t be loaded. Try Refresh.</p> : <HistoryRowsSkeleton />
      : !checks.items.length ? <p className={styles.empty}>{status ? "No checks with this status." : "No stock checks yet. Start one from the lists above."}</p>
      : <ul data-handoff="" className={styles.historyList}>{checks.items.map(check => <li key={check.id}>
        <button type="button" disabled={busy} onClick={() => onOpen(check.id)}>
          <span className={styles.historyMain}><strong>{ingredientTitle(check)}</strong><span>{dateTime(check.submittedAt ?? check.createdAt, timeZone)} · {check.countedRows} of {check.rowCount} counted</span></span>
          <StatusBadge status={check.status} /><ChevronRight size={16} aria-hidden="true" />
        </button>
      </li>)}</ul>}
    {checks && checks.total > 25 && <Pagination page={checks.page} total={checks.total} size={25} busy={busy} onPage={page => onShow(page, status)} />}
  </section>;
}

const periods = [{ value: 0, label: "Let the app decide" }, { value: 1, label: "hours" }, { value: 24, label: "days" }, { value: 168, label: "weeks" }];
function everyLabel(hours: number | null) {
  if (hours === null) return "app decides";
  const { value, label } = [...periods].reverse().find(period => period.value > 0 && hours % period.value === 0)!;
  return hours === value ? `every ${label.slice(0, -1)}` : `every ${hours / value} ${label}`;
}
export function CheckFrequency({ initial, busy, onSave }: { initial: ProductOption[]; busy: boolean; onSave: (productId: string, hours: number | null) => Promise<void> }) {
  const [period, setPeriod] = useState(0);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; products: ProductOption[] } | null>(null);
  const [error, setError] = useState("");
  const q = query.trim();
  // `initial` changes after a save, which reloads the shown settings.
  useEffect(() => {
    if (!q) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      inventoryRequest<Options>(`/api/stock/options?${new URLSearchParams({ q })}`, { signal: controller.signal })
        .then(data => { setFound({ query: q, products: data.products }); setError(""); })
        .catch(cause => { if (!controller.signal.aborted) setError(messageFor(cause)); });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [q, initial]);
  const products = q ? found?.products ?? [] : initial;
  return <details className={`${shared.panel} ${styles.frequency}`}>
    <summary>Change how often an ingredient is counted</summary>
    <p>The app asks for short-life food every 2 days and long-life food about once a week. Set your own time for anything that needs it.</p>
    {error && <p role="alert" className={shared.error}>{error}</p>}
    <form className={shared.toolbar} onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      void onSave(String(form.get("productId")), period ? Number(form.get("every")) * period : null);
    }}>
      <label className={shared.field}>Find ingredient<input type="search" value={query} maxLength={150} placeholder="Type a name" onChange={event => setQuery(event.target.value)} /></label>
      <label className={shared.field}>Ingredient<select key={q ? found?.query : ""} name="productId" required defaultValue=""><option value="">{q && found?.query !== q ? "Finding…" : products.length ? "Choose ingredient" : "No match"}</option>{products.map(product => <option key={product.id} value={product.id}>{product.name} ({everyLabel(product.frequencyHours)})</option>)}</select></label>
      <label className={shared.field}>Count every<select value={period} onChange={event => setPeriod(Number(event.target.value))}>{periods.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      {period > 0 && <label className={shared.field}>Number of {periods.find(option => option.value === period)!.label}<input key={period} name="every" type="number" min={1} max={Math.floor(8760 / period)} step={1} defaultValue={1} required /></label>}
      <button className={shared.button} disabled={busy}>Save</button>
    </form>
  </details>;
}
