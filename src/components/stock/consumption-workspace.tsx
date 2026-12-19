"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { inventoryRequest, messageFor, STOCK_UPDATED_EVENT } from "@/components/inventory/client-api";
import { OUTLOOK_PAGE_SIZE, type OutlookFilter, type OutlookSort } from "@/lib/stock/outlook-list";
import type { Options, OutlookListView } from "@/lib/stock/views";
import { IngredientDrawer, type Selected } from "./ingredient-drawer";
import { OutlookControls, OutlookTiles } from "./outlook-filters";
import { OutlookList } from "./outlook-list";
import { Pagination, StockFrame } from "./shared";
import shared from "./stock.module.css";
import styles from "./outlook.module.css";

export function ConsumptionWorkspace({ options }: { options: Options }) {
  const [query, setQuery] = useState("");
  const [applied, setApplied] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState<OutlookFilter | "">("");
  const [sort, setSort] = useState<OutlookSort>("urgent");
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<{ data: OutlookListView; key: string } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [selected, setSelected] = useState<Selected | null>(null);
  const params = new URLSearchParams({ sort, page: String(page) });
  if (applied.trim()) params.set("q", applied.trim().slice(0, 150));
  if (category) params.set("categoryId", category);
  if (status) params.set("status", status);
  const key = params.toString();

  // Only typing waits; filters, sorting and paging respond immediately.
  useEffect(() => {
    if (query === applied) return;
    const timer = window.setTimeout(() => { setApplied(query); setPage(1); }, 250);
    return () => window.clearTimeout(timer);
  }, [query, applied]);
  useEffect(() => {
    const controller = new AbortController();
    inventoryRequest<OutlookListView>(`/api/stock/outlook?${key}`, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) { setResult({ data, key }); setError(null); } })
      .catch(cause => { if (!controller.signal.aborted) setError({ key, message: messageFor(cause) }); });
    return () => controller.abort();
  }, [key, refresh]);

  useEffect(() => {
    const update = () => { if (document.visibilityState === "visible") setRefresh(value => value + 1); };
    const changed = (event: StorageEvent) => { if (event.key === STOCK_UPDATED_EVENT) update(); };
    window.addEventListener(STOCK_UPDATED_EVENT, update);
    window.addEventListener("storage", changed);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.removeEventListener(STOCK_UPDATED_EVENT, update);
      window.removeEventListener("storage", changed);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  const data = result?.data;
  const failed = error?.key === key;
  const waiting = (result?.key !== key && !failed) || query !== applied;
  const filtered = !!(applied || category || status);
  function clear() { setQuery(""); setApplied(""); setCategory(""); setStatus(""); setPage(1); }

  return <StockFrame active="/analytics" title="Stock outlook" description="See what may run out or expire first. Amounts and dates are estimates from your stock checks and batch dates.">
    {failed && <p role="alert" className={shared.error}>{error.message} <button type="button" className={styles.link} onClick={() => setRefresh(value => value + 1)}>Try again</button></p>}
    <OutlookTiles counts={data?.counts} status={status} onStatus={value => { setStatus(value); setPage(1); }} />

    <section className={styles.panel} aria-label="Ingredients">
      <OutlookControls query={query} category={category} sort={sort} categories={options.categories} onQuery={setQuery} onClearQuery={() => { setQuery(""); setApplied(""); setPage(1); }}
        onCategory={value => { setCategory(value); setPage(1); }} onSort={value => { setSort(value); setPage(1); }} />
      <div aria-busy={waiting} className={styles.results}>
        {!data ? <p className={styles.empty}>{failed ? "The stock outlook couldn’t be loaded." : "Loading ingredients…"}</p>
          : data.items.length ? <OutlookList items={data.items} grouped={sort === "urgent" && !status} categories={options.categories} asOf={data.asOf} timeZone={options.timeZone} onOpen={setSelected} />
          : filtered ? <div className={styles.empty}><strong>No ingredients match</strong><button type="button" className={styles.link} onClick={clear}>Clear filters</button></div>
          : <div className={styles.empty}><strong>No stock checks yet</strong><p>Count an ingredient to see how much is left and when it may run out.</p><Link href="/stock-reconciliation">Start a stock check</Link></div>}
      </div>
      {data && data.total > 0 && <div className={styles.foot}>
        <span role="status">{(data.page - 1) * OUTLOOK_PAGE_SIZE + 1}–{Math.min(data.page * OUTLOOK_PAGE_SIZE, data.total)} of {data.total}</span>
        {data.total > OUTLOOK_PAGE_SIZE && <Pagination page={data.page} total={data.total} size={OUTLOOK_PAGE_SIZE} busy={waiting} onPage={setPage} />}
      </div>}
    </section>
    {!!data?.uncounted && <p className={styles.uncounted}>{data.uncounted} {data.uncounted === 1 ? "ingredient in stock has" : "ingredients in stock have"} never been counted, so {data.uncounted === 1 ? "it isn’t" : "they aren’t"} listed here. <Link href="/stock-reconciliation">Start a stock check</Link></p>}
    <p className={styles.uncounted}>Want to see how surplus predictions work? <Link href="/analytics/sample">Open the sample kitchen</Link></p>
    <IngredientDrawer selected={selected} timeZone={options.timeZone} refresh={refresh} onClose={() => setSelected(null)} />
  </StockFrame>;
}
