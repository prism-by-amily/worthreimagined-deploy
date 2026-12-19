"use client";

import { useState } from "react";
import Link from "next/link";
import { Dialog } from "@/components/ui/dialog";
import { selectOutlook, type OutlookFilter, type OutlookRow, type OutlookSort } from "@/lib/stock/outlook-list";
import type { IngredientConsumption } from "@/lib/stock/views";
import { IngredientConsumptionCard } from "./ingredient-consumption-card";
import type { Selected } from "./ingredient-drawer";
import { OutlookControls, OutlookTiles } from "./outlook-filters";
import { OutlookList } from "./outlook-list";
import { StockFrame } from "./shared";
import styles from "./outlook.module.css";

export type SampleIngredient = IngredientConsumption & { row: OutlookRow };

/** The Stock outlook screen over invented ingredients. It makes no requests and saves nothing. */
export function SampleKitchen({ ingredients, asOf, timeZone }: { ingredients: SampleIngredient[]; asOf: string; timeZone: string }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState<OutlookFilter | "">("");
  const [sort, setSort] = useState<OutlookSort>("urgent");
  const [selected, setSelected] = useState<Selected | null>(null);
  const data = selectOutlook(ingredients.map(item => item.row), { q: query, categoryId: category, status, sort, page: 1 });
  const categories = [...new Set(ingredients.map(item => item.row.categoryId!))].sort().map(name => ({ id: name, name }));
  const open = ingredients.find(item => item.productId === selected?.productId);

  return <StockFrame active="/analytics" title="Sample kitchen" description="Stock outlook with invented ingredients, to show what may be safe to give away.">
    <div className={styles.sampleNote} role="note"><strong>Sample data</strong><p>This isn’t your stock, and nothing here is saved. Open an ingredient to see what is safe to give away.</p><Link href="/analytics">Back to your stock</Link></div>
    <OutlookTiles counts={data.counts} status={status} onStatus={setStatus} />
    <section className={styles.panel} aria-label="Sample ingredients">
      <OutlookControls query={query} category={category} sort={sort} categories={categories} onQuery={setQuery} onClearQuery={() => setQuery("")} onCategory={setCategory} onSort={setSort} />
      {data.items.length ? <OutlookList items={data.items} grouped={sort === "urgent" && !status} categories={categories} asOf={asOf} timeZone={timeZone} onOpen={setSelected} />
        : <div className={styles.empty}><strong>No ingredients match</strong><button type="button" className={styles.link} onClick={() => { setQuery(""); setCategory(""); setStatus(""); }}>Clear filters</button></div>}
      {data.total > 0 && <div className={styles.foot}><span role="status">1–{data.items.length} of {data.total}</span></div>}
    </section>
    <Dialog id="sample-ingredient" title="Ingredient details" className={styles.drawer} open={!!open} onClose={() => setSelected(null)}>
      {open && <div className={styles.details}><IngredientConsumptionCard key={open.productId} ingredient={open} timeZone={timeZone} sample /></div>}
    </Dialog>
  </StockFrame>;
}
