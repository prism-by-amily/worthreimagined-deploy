"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { ChevronRight, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Pagination } from "@/components/stock/shared";
import { useStockRefresh } from "@/components/stock/use-stock-refresh";
import outlook from "@/components/stock/outlook.module.css";
import { stockDate } from "@/lib/inventory/listing";
import { RECENT_DAYS, SUPPLIER_PAGE_SIZE, supplierHref, supplierPageHref, type SupplierListing, type SupplierSearch, type SupplierView } from "@/lib/suppliers/suppliers";
import { SupplierForm } from "./supplier-form";
import styles from "./suppliers.module.css";

const clean = (query: string) => query.trim().slice(0, 150);

export function SupplierList({ listing }: { listing: SupplierListing }) {
  const { items, search, counts, total, pages, timeZone } = listing;
  const router = useRouter();
  const [moving, startTransition] = useTransition();
  const [query, setQuery] = useState(search.q);
  const [sent, setSent] = useState(search.q);
  const [seen, setSeen] = useState(search.q);
  const [adding, setAdding] = useState(false);
  useStockRefresh(useCallback(() => router.refresh(), [router]));
  // Follow a search that changed elsewhere, such as the Back button, without overwriting what is being typed.
  if (search.q !== seen && !moving) {
    setSeen(search.q);
    if (search.q !== sent) { setSent(search.q); setQuery(search.q); }
  }
  function go(changes: Partial<SupplierSearch>) {
    const next = { q: clean(query), ...changes };
    setSent(next.q);
    startTransition(() => router.push(supplierHref(search, next), { scroll: false }));
  }
  useEffect(() => {
    const q = clean(query);
    if (q === sent) return;
    const timer = window.setTimeout(() => { setSent(q); startTransition(() => router.replace(supplierHref(search, { q }), { scroll: false })); }, 250);
    return () => window.clearTimeout(timer);
  }, [query, sent, search, router]);
  const waiting = moving || clean(query) !== sent;
  return <>
    <section className={outlook.panel} aria-label="Suppliers">
      <div className={`${outlook.controls} ${styles.controls}`} role="search"><div className={outlook.search}><Search size={17} aria-hidden="true" /><input aria-label="Search suppliers" placeholder="Search name, account, email or phone" value={query} maxLength={150} onChange={(event) => setQuery(event.target.value)} />
        {query && <button type="button" aria-label="Clear search" onClick={() => { setQuery(""); go({ q: "" }); }}><X size={15} /></button>}</div>
        <select aria-label="Which suppliers" value={search.view} onChange={(event) => go({ view: event.target.value as SupplierView })}><option value="active">Active ({counts.active})</option><option value="archived">Archived ({counts.archived})</option></select>
        <Button type="button" onClick={() => setAdding(true)}><Plus size={17} aria-hidden="true" />Add supplier</Button></div>
      <div aria-busy={waiting} className={outlook.results}>{items.length ? <>
        <div className={`${outlook.columns} ${styles.columns}`} aria-hidden="true"><span>Supplier</span><span>Contact</span><span>Last delivery here</span><span>Deliveries</span><span>Problems, {RECENT_DAYS} days</span></div>
        <ul>{items.map((row) => <li key={row.id}><Link className={`${outlook.row} ${styles.row}`} href={supplierPageHref(row.id)}>
          <span className={outlook.name}><strong>{row.name}</strong>{row.accountReference && <small>Account {row.accountReference}</small>}</span>
          <span className={styles.contact}>{row.email || row.phone ? <>{row.email}{row.phone && <small>{row.phone}</small>}</> : <span className={styles.none}>No contact details</span>}</span>
          <span className={styles.number}>{row.lastDeliveryAt ? <><span className={styles.unit}>Last delivery</span>{stockDate(row.lastDeliveryAt, timeZone, true).split(",")[0]}</> : <span className={styles.none}>No deliveries yet</span>}</span>
          <span className={`${styles.number} ${row.deliveries ? "" : styles.wide}`}>{row.deliveries}<span className={styles.unit}>{row.deliveries === 1 ? "delivery" : "deliveries"}</span></span>
          <span className={`${styles.number} ${row.problems ? styles.problem : styles.none}`}>{row.problems ? <strong>{row.problems} {row.problems === 1 ? "item" : "items"}</strong> : <><span className={styles.wide}>None recorded</span><span className={styles.unit}>No problems recorded</span></>}{row.problems > 0 && <span className={styles.unit}>with a problem</span>}</span>
          <ChevronRight size={16} aria-hidden="true" />
        </Link></li>)}</ul>
      </> : search.q ? <div className={outlook.empty}><strong>No suppliers match</strong><button type="button" className={outlook.link} onClick={() => { setQuery(""); go({ q: "" }); }}>Clear search</button></div>
        : search.view === "archived" ? <div className={outlook.empty}><strong>No archived suppliers</strong><button type="button" className={outlook.link} onClick={() => go({ view: "active" })}>Show active suppliers</button></div>
          : <div className={outlook.empty}><strong>No suppliers yet</strong><p>Add one here, or while you register a delivery.</p></div>}</div>
      <div className={outlook.foot}><span role="status">{total ? `${(search.page - 1) * SUPPLIER_PAGE_SIZE + 1}–${Math.min(search.page * SUPPLIER_PAGE_SIZE, total)} of ${total}` : "0 results"}. Deliveries and problems are for {listing.locationName}.</span>{pages > 1 && <Pagination page={search.page} total={total} size={SUPPLIER_PAGE_SIZE} busy={waiting} onPage={(page) => go({ page })} />}</div>
    </section>
    <Dialog id="add-supplier" title="Add supplier" className={styles.dialog} open={adding} onClose={() => setAdding(false)}>
      {adding && <SupplierForm submitLabel="Add supplier" confirmLabel="It’s a different supplier, add it" request={(draft) => ({ path: "/api/suppliers", method: "POST", body: draft })}
        onSaved={(supplier) => { setAdding(false); router.push(supplierPageHref(supplier.id)); }} onCancel={() => setAdding(false)} />}
    </Dialog>
  </>;
}
