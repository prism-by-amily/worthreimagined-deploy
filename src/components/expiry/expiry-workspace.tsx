"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Search, X } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { IngredientIllustration } from "@/components/stock/ingredient-illustration";
import { Pagination } from "@/components/stock/shared";
import outlook from "@/components/stock/outlook.module.css";
import { actionLabel, actionStatusLabel, closedAction } from "@/lib/expiry/actions";
import { EXPIRY_PAGE_SIZE, expiryDates, expiryGroup, expiryHref, expiryViews, printedDateStatus, printedDay, printedWhen, type ExpiryGroup, type ExpiryItem, type ExpiryListing, type ExpirySearch } from "@/lib/expiry/presentation";
import { stockDate, stockQuantity } from "@/lib/inventory/listing";
import { ExpiryDetails } from "./expiry-details";
import { ExpiryFrame } from "./expiry-frame";
import { ExpiryRefresh } from "./expiry-refresh";
import styles from "./expiry.module.css";

// The filters overlap ("within 1 week" includes today); these groups do not.
const groups: { name: ExpiryGroup; title: string; hint?: string }[] = [
  { name: "expired", title: "Past use-by", hint: "Do not use. Keep it apart and follow your disposal procedure." },
  { name: "today", title: "Due today" },
  { name: "unknown", title: "Missing dates", hint: "Check the label before using this stock." },
  { name: "review", title: "Quality review", hint: "Best-before has passed. Check the quality before using it." },
  { name: "three-days", title: "1 to 3 days left" },
  { name: "week", title: "4 to 7 days left" },
  { name: "month", title: "Over 1 week left" },
  { name: "later", title: "Over 1 month left" },
  { name: "exempt", title: "No printed date needed", hint: "Confirmed when the stock was registered." },
];
const dateTypes: Record<ExpiryItem["dateType"], string> = { USE_BY: "Use-by", BEST_BEFORE: "Best-before", UNKNOWN: "Date type not known", NOT_APPLICABLE: "Printed date" };
const clean = (query: string) => query.trim().slice(0, 150);

export function ExpiryWorkspace({ listing, give = null }: { listing: ExpiryListing; give?: string | null }) {
  const { counts, search, items, asOf, timeZone } = listing;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState(search.q);
  const [sent, setSent] = useState(search.q);
  const [seen, setSeen] = useState(search.q);
  // A forecast link names one batch and an amount, so open that batch straight away.
  const [selected, setSelected] = useState<string | null>(() => give ? items.find(item => item.code === search.q)?.id ?? null : null);
  // Follow a search that changed elsewhere, such as the Back button, without overwriting what is being typed.
  if (search.q !== seen && !pending) {
    setSeen(search.q);
    if (search.q !== sent) { setSent(search.q); setQuery(search.q); }
  }

  function go(changes: Partial<ExpirySearch>, replace = false) {
    const next = { q: clean(query), ...changes };
    setSent(next.q);
    startTransition(() => router[replace ? "replace" : "push"](expiryHref(search, next), { scroll: false }));
  }
  // Only typing waits; tiles, date type and paging respond immediately.
  useEffect(() => {
    const q = clean(query);
    if (q === sent) return;
    const timer = window.setTimeout(() => {
      setSent(q);
      startTransition(() => router.replace(expiryHref(search, { q }), { scroll: false }));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, sent, search, router]);

  const updated = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone }).format(new Date(asOf));
  const filtered = Boolean(search.q || search.dateType !== "all" || search.view !== "all");
  const waiting = pending || clean(query) !== sent;
  const dates = expiryDates(asOf, timeZone);
  const rows = items.map(item => {
    const status = printedDateStatus(item.dateType, item.printedExpiryDate, asOf, timeZone);
    return { item, status, group: expiryGroup(status, item.printedExpiryDate, dates) };
  });
  const open = rows.find(row => row.item.id === selected);
  function clear() { setQuery(""); go({ q: "", view: "all", dateType: "all" }); }

  return <ExpiryFrame>
    <div className={`${outlook.tiles} ${styles.tiles}`} role="group" aria-label="Filter by printed date">{expiryViews.map(({ value, label }) =>
      <button key={value} type="button" data-view={value} data-empty={counts[value] === 0} aria-pressed={search.view === value} onClick={() => go({ view: value })}><strong>{counts[value]}</strong><span>{label}</span></button>)}</div>

    <section className={outlook.panel} aria-label="Stock by printed date">
      <div className={outlook.controls} role="search">
        <div className={outlook.search}><Search size={17} aria-hidden="true" /><input aria-label="Search products, batches or suppliers" placeholder="Search products, batches or suppliers" value={query} maxLength={150} onChange={event => setQuery(event.target.value)} />
          {query && <button type="button" aria-label="Clear search" onClick={() => { setQuery(""); go({ q: "" }); }}><X size={15} /></button>}</div>
        <select aria-label="Printed date type" value={search.dateType} onChange={event => go({ dateType: event.target.value as ExpirySearch["dateType"] })}><option value="all">All date types</option><option value="use-by">Use-by</option><option value="best-before">Best-before</option></select>
      </div>
      <div aria-busy={waiting} className={outlook.results}>
        {rows.length ? <>
          <div className={`${outlook.columns} ${styles.columns}`} aria-hidden="true"><span>Product</span><span>Printed date</span><span>Recorded stock</span><span>Plan</span></div>
          {groups.map(group => ({ ...group, list: rows.filter(row => row.group === group.name) })).filter(group => group.list.length).map(group => <section key={group.name} aria-label={group.title}>
            <div className={outlook.groupHead}><h2>{group.title}</h2>{group.hint && <p>{group.hint}</p>}</div>
            <ul>{group.list.map(({ item, status }) => <li key={item.id}><button type="button" className={`${outlook.row} ${styles.row}`} aria-haspopup="dialog" onClick={() => setSelected(item.id)}>
              <span className={outlook.art}><IngredientIllustration name={item.name} /></span>
              <span className={outlook.name}><strong>{item.name}</strong><small>Batch {item.manufacturerBatchNumber ?? item.code}</small></span>
              <span className={styles.when} data-tone={status.tone}><strong>{printedWhen(status)}</strong><small>{dateTypes[item.dateType]}{item.printedExpiryDate && ` ${printedDay(item.printedExpiryDate, asOf)}`}</small></span>
              <span className={styles.stock}><strong>{stockQuantity(item.remaining, item.unit)}</strong>{item.held !== "0" && <small data-warn>{stockQuantity(item.held, item.unit)} held</small>}{item.hasOpenedContainers && <small data-warn>Some opened</small>}<small>{item.storage.join(" · ")}</small></span>
              <span className={styles.plan} data-open={Boolean(item.action && !closedAction(item.action.status))}>{item.action ? <><strong>{actionLabel(item.action.kind)}</strong><small>{actionStatusLabel(item.action.status)}{!closedAction(item.action.status) && ` · due ${stockDate(item.action.dueAt, timeZone, true)}`}</small></> : <small>No plan yet</small>}</span>
              <ChevronRight size={16} aria-hidden="true" />
            </button></li>)}</ul>
          </section>)}
        </> : filtered ? <div className={outlook.empty}><strong>No stock matches</strong><button type="button" className={outlook.link} onClick={clear}>Clear filters</button></div>
          : <div className={outlook.empty}><strong>No stock recorded yet</strong><p>Add a delivery and its printed dates will show here.</p><Link href="/inventory">Open inventory</Link></div>}
      </div>
      <div className={outlook.foot}>
        <span role="status">{listing.total ? `${(search.page - 1) * EXPIRY_PAGE_SIZE + 1}–${Math.min(search.page * EXPIRY_PAGE_SIZE, listing.total)} of ${listing.total} ${listing.total === 1 ? "batch" : "batches"}` : "0 batches"}</span>
        {listing.pages > 1 && <Pagination page={search.page} total={listing.total} size={EXPIRY_PAGE_SIZE} busy={waiting} onPage={page => go({ page })} />}
        <div className={styles.updated}><span>Updated {updated}</span><ExpiryRefresh asOf={asOf} refreshAt={listing.refreshAt} /></div>
      </div>
    </section>
    <p className={outlook.uncounted}>These are printed dates and recorded amounts. Check what is on the shelf, and check the labels on opened containers separately. Held stock can’t be used.</p>

    <Dialog id="expiry-details" title="Stock details" className={outlook.drawer} open={!!open} onClose={() => setSelected(null)}>
      {open && <ExpiryDetails key={open.item.id} item={open.item} status={open.status} listing={listing} give={open.item.code === search.q ? give : null} />}
    </Dialog>
  </ExpiryFrame>;
}
