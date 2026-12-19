"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Decimal } from "@/lib/inventory/quantities";
import type { IngredientConsumption } from "@/lib/stock/views";
import { ConsumptionCard } from "./consumption-card";
import { IngredientIllustration } from "./ingredient-illustration";
import { amount, outlookAmount, shortDate } from "./consumption-format";
import { ExpiryRisk } from "./expiry-risk";
import { dateTime } from "./shared";
import { StockPrediction } from "./stock-prediction";
import styles from "./stock.module.css";

type Props = { ingredient: IngredientConsumption; timeZone: string; sample?: boolean };
export function IngredientConsumptionCard({ ingredient, timeZone, sample }: Props) {
  const [visible, setVisible] = useState(12);
  const [visibleChecks, setVisibleChecks] = useState(12);
  const graph = useRef<HTMLDivElement>(null);
  const [latest, ...past] = ingredient.items;
  useEffect(() => {
    if (graph.current) graph.current.scrollLeft = graph.current.scrollWidth;
  }, [latest?.id]);
  if (!latest) return null;
  const rows = [...ingredient.items].sort((a, b) => Date.parse(a.endAt) - Date.parse(b.endAt)).slice(-visibleChecks);
  const max = Math.max(...rows.map(row => Number(row.closingQuantity)), 0);
  const { outlook } = ingredient;
  // Historical ranges describe the past, so they keep the count shown in that range.
  const dated = outlook.state === "unavailable" && outlook.reason === "historical_range";
  const noStock = dated ? new Decimal(latest.closingQuantity).isZero() : outlook.state === "unavailable" && outlook.reason === "out_of_stock";
  const estimate = outlook.state === "ready" && !outlook.shortHistory ? outlook : null;
  const left = dated ? latest.closingQuantity : estimate ? estimate.stock : outlook.recorded;
  const usage = latest.dataQuality !== "BASELINE" && latest.totalConsumptionQuantity !== null && new Decimal(latest.totalConsumptionQuantity).gte(0) ? latest.totalConsumptionQuantity : null;
  const checkTime = (at: string) => new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(at));
  const checkStamp = (at: string) => new Intl.DateTimeFormat("en-GB", { timeZone, dateStyle: "medium", timeStyle: "medium" }).format(new Date(at));
  const reviewCount = ingredient.items.filter(item => item.dataQuality === "NEEDS_REVIEW").length;
  return <article className={styles.ingredientSpace} aria-label={`${ingredient.name} consumption`}>
    <header className={styles.ingredientIdentity}>
      <div><span className={styles.ingredientEyebrow}>INGREDIENT</span><h3>{ingredient.name}</h3><p>{ingredient.items.length} stock {ingredient.items.length === 1 ? "check" : "checks"}{reviewCount > 0 ? ` · ${reviewCount} to review` : ""}</p></div>
      <div className={styles.ingredientArt}><IngredientIllustration name={ingredient.name}/></div>
    </header>
    <div className={styles.latestCheck}>
      <span className={styles.ingredientEyebrow}>{dated ? "STOCK LEFT" : "STOCK NOW"}</span>
      {noStock && <div className={styles.emptyStockAlert} role="status"><strong>No stock left</strong><span>{new Decimal(latest.closingQuantity).isZero() ? `The stock check on ${dateTime(latest.endAt, timeZone)} found none left.` : "No usable stock is recorded."}</span><Link href="/inventory">Add or review stock →</Link></div>}
      <div className={styles.usageHeadline}><strong>{estimate ? outlookAmount(left, latest.unit) : amount(left, latest.unit)}</strong>
        <span>{dated ? `Left at last check · ${dateTime(latest.endAt, timeZone)}` : `${estimate ? "Estimated" : "Recorded"} · last counted ${amount(latest.closingQuantity, latest.unit)} on ${dateTime(latest.endAt, timeZone)}`}</span></div>
      {!dated && <ExpiryRisk name={ingredient.name} outlook={outlook} surplus={ingredient.surplus} unit={ingredient.unit} timeZone={timeZone} sample={sample}/>}
      <div className={styles.checkUsageSummary}>
        <span>Consumption since previous check</span>
        <strong>{usage !== null ? `${amount(usage, latest.unit)} · estimated${latest.dataQuality === "NEEDS_REVIEW" ? " · needs review" : ""}` : latest.dataQuality === "BASELINE" ? "First count — check again to estimate consumption" : "Stock increased or records need review"}</strong>
      </div>
      <StockPrediction name={ingredient.name} outlook={outlook} unit={ingredient.unit} timeZone={timeZone}/>
      <details className={styles.usageDetails}><summary>Usage behind this count</summary><ConsumptionCard observation={latest} timeZone={timeZone} embedded/></details>
    </div>
    <section className={styles.ingredientTrend} aria-label={`${ingredient.name} trend`}>
      <h4>Stock left after each check</h4>
      <div ref={graph} className={styles.chartScroll} tabIndex={0} role="region" aria-label={`${ingredient.name} stock check graph`}><div className={styles.columnChart} role="list">
        {rows.map(row => <div key={row.id} className={styles.chartColumn} role="listitem" aria-label={`Stock check ${checkStamp(row.endAt)}: ${amount(row.closingQuantity, row.unit)} left`}><div className={styles.chartStem}><span className={styles.chartValue}>{amount(row.closingQuantity, row.unit)}</span><div className={`${styles.chartFill} ${new Decimal(row.closingQuantity).isZero() ? styles.emptyChartFill : ""}`} aria-hidden="true" style={{ height: `${max > 0 && Number(row.closingQuantity) > 0 ? Math.max(3, Number(row.closingQuantity) / max * 68) : 3}px` }}/></div><span className={styles.chartDate}>{shortDate(row.endAt, timeZone)}<time dateTime={row.endAt}>{checkTime(row.endAt)}</time></span></div>)}
      </div></div>
      {ingredient.items.length > visibleChecks && <button type="button" className={`${styles.button} ${styles.secondary}`} onClick={() => setVisibleChecks(visibleChecks + 12)}>Show earlier checks</button>}
    </section>
    {past.length > 0 && <details className={styles.ingredientPast}><summary>Past checks <span>{past.length}</span></summary><div className={styles.ingredientPastList}>{past.slice(0, visible).map(item => <ConsumptionCard key={item.id} observation={item} timeZone={timeZone} embedded/>)}</div>{past.length > visible && <button type="button" className={`${styles.button} ${styles.secondary}`} onClick={() => setVisible(visible + 12)}>Show more</button>}</details>}
  </article>;
}
