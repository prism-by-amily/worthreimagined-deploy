"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, ClipboardCheck, Search, X } from "lucide-react";
import { inventoryRequest, messageFor } from "@/components/inventory/client-api";
import { CHECK_SELECTION_LIMIT, INGREDIENT_PAGE_SIZE, selectIngredientPage, toggleIngredient } from "@/lib/stock/ingredient-selection";
import type { Options, ProductOption } from "@/lib/stock/views";
import { dateTime } from "./shared";
import styles from "./stock.module.css";

type View = "all" | "selected";

export function IngredientPicker({ initial, busy, onStart }: { initial: Options; busy: boolean; onStart: (ids: string[]) => void }) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [view, setView] = useState<View>("all");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ProductOption[]>([]);
  const [result, setResult] = useState({ data: initial, key: "q=&categoryId=&page=1" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [refresh, setRefresh] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const params = new URLSearchParams({ q: query.trim().slice(0, 150), categoryId: category, page: String(page) });
  const requestKey = params.toString();
  const selectedView = view === "selected";

  useEffect(() => {
    if (selectedView) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true); setError(null);
      inventoryRequest<Options>(`/api/stock/options?${requestKey}`, { signal: controller.signal })
        .then(data => { if (!controller.signal.aborted) setResult({ data, key: requestKey }); })
        .catch(cause => { if (!controller.signal.aborted) setError({ key: requestKey, message: messageFor(cause) }); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [requestKey, selectedView, refresh, initial.asOf]);
  useEffect(() => { list.current?.scrollTo({ top: 0 }); }, [result.key, selectedView, query, category]);

  const data = result.data;
  const waiting = !selectedView && (loading || result.key !== requestKey);
  const loadError = !selectedView && error?.key === requestKey ? error.message : "";
  const locked = busy || waiting;
  const chosen = new Set(selected.map(item => item.id));
  const rows = selectedView ? selected.filter(item => (!category || item.categoryId === category) && item.name.toLowerCase().includes(query.trim().toLowerCase())) : data.products;
  const total = selectedView ? rows.length : data.total;
  const selectedOnPage = rows.filter(item => chosen.has(item.id)).length;
  const allOnPage = rows.length > 0 && selectedOnPage === rows.length;
  const slots = CHECK_SELECTION_LIMIT - selected.length;
  const pages = Math.max(1, Math.ceil(total / INGREDIENT_PAGE_SIZE));
  const categories = new Map(data.categories.map(item => [item.id, item.name]));
  const start = selectedView || !total ? total ? 1 : 0 : (data.page - 1) * INGREDIENT_PAGE_SIZE + 1;
  const end = selectedView ? total : Math.min(data.page * INGREDIENT_PAGE_SIZE, total);
  function changeView(next: View) { setView(next); setPage(1); }
  function selectPage() {
    setSelected(current => allOnPage ? current.filter(item => !rows.some(row => row.id === item.id)) : selectIngredientPage(current, rows));
  }

  return <section className={`${styles.panel} ${styles.ingredientPicker}`} aria-labelledby={`${id}-title`}>
    <header className={styles.pickerHeader}>
      <span className={styles.pickerIcon} aria-hidden="true"><ClipboardCheck size={22} strokeWidth={1.7} /></span>
      <div><h2 id={`${id}-title`}>Count something else</h2><p>Choose any ingredients, even if they aren’t due today.</p></div>
      <span className={styles.pickerCatalogue}>{data.summary?.all ?? initial.total} ingredients</span>
    </header>
    <div className={styles.pickerFilters}>
      <div className={styles.pickerSearch}><Search size={17} aria-hidden="true" /><input aria-label="Search ingredients" placeholder="Search ingredients…" value={query} maxLength={150} onChange={event => { setQuery(event.target.value); setPage(1); }} />{query && <button type="button" aria-label="Clear ingredient search" onClick={() => { setQuery(""); setPage(1); }}><X size={15} /></button>}</div>
      <select aria-label="Ingredient category" value={category} onChange={event => { setCategory(event.target.value); setPage(1); }}><option value="">All categories</option>{data.categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
    </div>
    <div className={styles.pickerViews} role="group" aria-label="Show ingredients">
      <button type="button" aria-pressed={view === "all"} onClick={() => changeView("all")}>All <span>{data.summary?.all ?? initial.total}</span></button>
      <button type="button" aria-pressed={selectedView} onClick={() => changeView("selected")}>Selected <span>{selected.length}</span></button>
    </div>
    {loadError && <div role="alert" className={styles.pickerError}>{loadError} <button type="button" onClick={() => setRefresh(value => value + 1)}>Try again</button></div>}
    <div className={styles.pickerListHead}>
      <label><input type="checkbox" aria-label="Select ingredients on this page" checked={allOnPage} ref={input => { if (input) input.indeterminate = selectedOnPage > 0 && !allOnPage; }} disabled={locked || !rows.length || (!allOnPage && slots === 0)} onChange={selectPage} /><span>{allOnPage ? "Page selected" : "Select this page"}</span></label>
      <span role="status">{loadError ? "Couldn’t load ingredients" : waiting ? "Finding ingredients…" : `${start}–${end} of ${total}`}</span>
    </div>
    <div ref={list} className={styles.pickerScroll} role="group" aria-label="Ingredients" tabIndex={0} aria-busy={waiting && !loadError}>
      <div className={styles.pickerColumnHead} aria-hidden="true"><span>Ingredient</span><span>Last checked</span></div>
      {rows.map(product => {
        const active = chosen.has(product.id);
        return <label key={product.id} className={`${styles.pickerRow} ${active ? styles.pickerRowSelected : ""}`}>
          <input type="checkbox" aria-label={`Select ${product.name}`} checked={active} disabled={locked || (!active && slots === 0)} onChange={() => setSelected(current => toggleIngredient(current, product))} />
          <div className={styles.pickerProduct}><strong>{product.name}</strong><span>{categories.get(product.categoryId ?? "") ?? "Uncategorised"}</span></div>
          <span className={styles.pickerLastCheck}>{product.lastCheck ? dateTime(product.lastCheck, data.timeZone) : "Never checked"}</span>
        </label>;
      })}
      {!rows.length && <div className={styles.pickerEmpty}><Search size={22} aria-hidden="true" /><strong>{waiting ? "Finding ingredients…" : selectedView ? "No selected ingredients here" : "No ingredients found"}</strong><p>{selectedView && !selected.length ? "Select ingredients from All to build your check." : "Try another search or category."}</p>{(query || category) && <button type="button" onClick={() => { setQuery(""); setCategory(""); setPage(1); }}>Clear filters</button>}</div>}
    </div>
    {!selectedView && <div className={styles.pickerPagination}><span>Page {data.page} of {pages}</span><div><button type="button" aria-label="Previous ingredient page" disabled={locked || data.page <= 1} onClick={() => setPage(data.page - 1)}><ChevronLeft size={16} />Previous</button><button type="button" aria-label="Next ingredient page" disabled={locked || data.page >= pages} onClick={() => setPage(data.page + 1)}>Next<ChevronRight size={16} /></button></div></div>}
    <footer className={styles.pickerFooter}>
      <div><strong>{selected.length ? `${selected.length} ingredients selected` : "Choose ingredients to begin"}</strong><p>{slots === 0 ? "This round is full. Start your check or remove an ingredient." : `Up to ${CHECK_SELECTION_LIMIT} per check · selections stay across pages`}</p></div>
      <div>{selected.length > 0 && <button type="button" className={styles.pickerClear} disabled={busy} onClick={() => setSelected([])}>Clear selection</button>}<button type="button" className={styles.button} disabled={busy || !selected.length} onClick={() => onStart(selected.map(item => item.id))}>{busy ? "Starting…" : "Start check"}<ArrowRight size={16} aria-hidden="true" /></button></div>
    </footer>
    <p className={styles.pickerHint}>Includes each ingredient’s batches and containers, with their expiry dates.</p>
  </section>;
}
