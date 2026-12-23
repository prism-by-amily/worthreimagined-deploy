"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { ChevronRight, Search, X } from "lucide-react";
import { IngredientIllustration } from "@/components/stock/ingredient-illustration";
import { Pagination } from "@/components/stock/shared";
import { useStockRefresh } from "@/components/stock/use-stock-refresh";
import outlook from "@/components/stock/outlook.module.css";
import { ALLERGEN_PAGE_SIZE, allergenGroups, allergenHref, allergenViews, productAllergensHref, type AllergenGroup, type AllergenListing, type AllergenRow, type AllergenSearch, type AllergenView } from "@/lib/allergens/allergens";
import { AllergenLine } from "./allergen-line";
import styles from "./allergens.module.css";

const batches = (count: number) => `${count} ${count === 1 ? "batch" : "batches"}`;
const tiles: Record<AllergenView, string> = { all: "All products", check: "Labels to check", hold: "On hold", checked: "Checked" };
const groups: Record<AllergenGroup, { title: string; hint?: string }> = {
  HOLD: { title: "On hold", hint: "Something changed. Read the label again." },
  CHECK: { title: "Labels to check", hint: "In stock here, and can’t be offered yet." },
  CHECKED: { title: "Checked" },
  LATER: { title: "Not checked, none in stock here" },
};
const clean = (query: string) => query.trim().slice(0, 150);

function Says({ row }: { row: AllergenRow }) {
  if (row.group === "HOLD") return <><strong>On hold</strong><small>{row.reason}</small></>;
  if (!row.label) return row.group === "CHECK" ? <strong>Never checked</strong> : <>Never checked</>;
  return <><AllergenLine label={row.label} />{row.group === "CHECK" && <small>From the last label checked</small>}</>;
}

export function AllergenList({ listing }: { listing: AllergenListing }) {
  const { items, search, counts, total, pages } = listing;
  const router = useRouter();
  const [moving, startTransition] = useTransition();
  const [query, setQuery] = useState(search.q);
  const [sent, setSent] = useState(search.q);
  const [seen, setSeen] = useState(search.q);
  useStockRefresh(useCallback(() => router.refresh(), [router]));
  // Follow a search that changed elsewhere, such as the Back button, without overwriting what is being typed.
  if (search.q !== seen && !moving) {
    setSeen(search.q);
    if (search.q !== sent) { setSent(search.q); setQuery(search.q); }
  }
  function go(changes: Partial<AllergenSearch>) {
    const next = { q: clean(query), ...changes };
    setSent(next.q);
    startTransition(() => router.push(allergenHref(search, next), { scroll: false }));
  }
  useEffect(() => {
    const q = clean(query);
    if (q === sent) return;
    const timer = window.setTimeout(() => { setSent(q); startTransition(() => router.replace(allergenHref(search, { q }), { scroll: false })); }, 250);
    return () => window.clearTimeout(timer);
  }, [query, sent, search, router]);
  const countOf = (view: AllergenView) => view === "all" ? allergenGroups.reduce((sum, group) => sum + counts[group], 0) : counts[({ check: "CHECK", hold: "HOLD", checked: "CHECKED" } as const)[view]];
  const waiting = moving || clean(query) !== sent;
  return <>
    <div className={`${outlook.tiles} ${styles.tiles}`} role="group" aria-label="Filter by status">{allergenViews.map((view) => <button key={view} type="button" data-view={view} data-empty={countOf(view) === 0} aria-pressed={search.view === view} onClick={() => go({ view })}><strong>{countOf(view)}</strong><span>{tiles[view]}</span></button>)}</div>
    <section className={outlook.panel} aria-label="Products and their allergens">
      <div className={outlook.controls} role="search"><div className={outlook.search}><Search size={17} aria-hidden="true" /><input aria-label="Search products" placeholder="Search product, brand or barcode" value={query} maxLength={150} onChange={(event) => setQuery(event.target.value)} />
        {query && <button type="button" aria-label="Clear search" onClick={() => { setQuery(""); go({ q: "" }); }}><X size={15} /></button>}</div></div>
      <div aria-busy={waiting} className={outlook.results}>{items.length ? <>
        <div className={`${outlook.columns} ${styles.columns}`} aria-hidden="true"><span>Product</span><span>What the label says</span><span>In stock here</span></div>
        {allergenGroups.map((group) => ({ group, ...groups[group], list: items.filter((row) => row.group === group) })).filter(({ list }) => list.length).map(({ group, title, hint, list }) => <section key={group} aria-label={title}>
          <div className={outlook.groupHead}><h2>{title}</h2>{hint && <p>{hint}</p>}</div>
          <ul>{list.map((row) => <li key={row.id}><Link className={`${outlook.row} ${styles.row}`} href={productAllergensHref(row.id)}>
            <span className={outlook.art}><IngredientIllustration name={row.name} /></span>
            <span className={outlook.name}><strong>{row.name}</strong>{row.brand && <small>{row.brand}</small>}</span>
            <span className={styles.says} data-group={group}><Says row={row} /></span>
            <span className={styles.here} data-waiting={row.waiting > 0}>{row.batches ? <><strong>{row.waiting ? `${row.waiting} to check` : batches(row.batches)}</strong><small>{row.waiting ? `of ${batches(row.batches)}` : "all checked"}</small></> : <small>None</small>}</span>
            <ChevronRight size={16} aria-hidden="true" />
          </Link></li>)}</ul>
        </section>)}
      </> : search.q || search.view !== "all" ? <div className={outlook.empty}><strong>No products match</strong><button type="button" className={outlook.link} onClick={() => { setQuery(""); go({ q: "", view: "all" }); }}>Clear filters</button></div>
        : <div className={outlook.empty}><strong>No products yet</strong><p>Products appear here once you register a delivery.</p></div>}</div>
      <div className={outlook.foot}><span role="status">{total ? `${(search.page - 1) * ALLERGEN_PAGE_SIZE + 1}–${Math.min(search.page * ALLERGEN_PAGE_SIZE, total)} of ${total}` : "0 results"}</span>{pages > 1 && <Pagination page={search.page} total={total} size={ALLERGEN_PAGE_SIZE} busy={waiting} onPage={(page) => go({ page })} />}</div>
    </section>
  </>;
}
