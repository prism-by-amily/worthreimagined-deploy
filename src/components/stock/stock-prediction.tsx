"use client";
import { useId, useRef, useState } from "react";
import { Decimal } from "@/lib/inventory/quantities";
import type { StockOutlook } from "@/lib/stock/outlook";
import { observedTime, outlookAmount, shortDate } from "./consumption-format";
import { ForecastChart } from "./forecast-chart";
import styles from "./stock.module.css";

type Props = { name: string; outlook: StockOutlook; unit: string; timeZone: string };
const tabs = [{ period: "daily", label: "Early estimate" }, { period: "weekly", label: "Weekly" }, { period: "monthly", label: "Monthly" }] as const;
const horizonLabels = { daily: "By tonight", weekly: "By Sunday", monthly: "By month end" };
const reasons = {
  not_enough_history: "An early prediction starts after 3 approved checks with usable consumption records.",
  check_needed: "The last count is over 7 days old. Count again to get a prediction.",
  needs_review: "Review the latest usage or stockout flags before predicting.",
  historical_range: "Clear date filters to predict from the latest check.",
  out_of_stock: "No usable stock is recorded. Replenish before service.",
};

export function StockPrediction({ name, outlook, unit, timeZone }: Props) {
  const [period, setPeriod] = useState<(typeof tabs)[number]["period"]>("daily");
  const id = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const ready = outlook.state === "ready" ? outlook : null;
  const projection = ready?.projections.find(item => item.period === period);
  const status = outlook.state === "ready" ? ready?.uncertain ? "Less certain" : projection?.early ? "Early estimate" : "Estimated" : {
    not_enough_history: "Building trend", check_needed: "Check needed", needs_review: "Needs review",
    historical_range: "History", out_of_stock: "Out of stock",
  }[outlook.reason];
  const balance = projection ? new Decimal(projection.balance) : null;
  return <section className={`${styles.prediction} ${outlook.state === "unavailable" && outlook.reason === "out_of_stock" ? styles.predictionEmpty : ""}`} aria-label={`${name} stock predictions`}>
    <div className={styles.predictionTabs} role="tablist" aria-label={`${name} prediction period`}>
      {tabs.map((tab, index) => <button key={tab.period} ref={button => { buttons.current[index] = button; }} type="button" role="tab" id={`${id}-${tab.period}`} aria-controls={`${id}-panel`} aria-selected={period === tab.period} tabIndex={period === tab.period ? 0 : -1} onClick={() => setPeriod(tab.period)} onKeyDown={event => {
        const next = event.key === "ArrowRight" ? (index + 1) % tabs.length : event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : null;
        if (next !== null) { event.preventDefault(); setPeriod(tabs[next].period); buttons.current[next]?.focus(); }
      }}>{tab.label}</button>)}
    </div>
    <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${period}`} tabIndex={0} className={styles.predictionPanel}>
    <div className={styles.predictionHeader}><h4>Predicted stock</h4><span className={styles.badge}>{status}</span></div>
    {ready && projection && balance ? <>
      <div className={`${styles.predictionSummary} ${balance.lt(0) ? styles.predictionShort : ""}`}>
        <div><strong>{outlookAmount(projection.balance, unit)}</strong><span>{balance.lt(0) ? "possible shortage" : balance.isZero() ? "runs out" : "expected left"}</span></div>
        <p>{horizonLabels[period]}<time dateTime={projection.endAt}>{shortDate(new Date(Date.parse(projection.endAt) - 1).toISOString(), timeZone)}</time></p>
      </div>
      <ForecastChart key={`${period}/${ready.asOf}`} name={name} stock={ready.stock} dailyUse={ready.dailyUse} losses={ready.losses} runsOutAt={ready.runsOutAt} startAt={ready.asOf} endAt={projection.endAt} unit={unit} timeZone={timeZone}/>
      <p className={styles.predictionNote}>Based on {ready.sampleChecks} checks over {observedTime(ready.historyDays)}{ready.historyDays < 1 ? ". Counts this close together can greatly exaggerate use. Predictions settle once counts cover a full day." : "."}{ready.uncertain && " The last count is over 2 days old, so this is less certain."}</p>
      <details className={styles.predictionDetails}><summary>How it’s estimated</summary>
        <p>Recent checks carry more weight, with a 7-day half-life. Estimated use: {outlookAmount(ready.dailyUse, unit)} per day.</p>
        <p>Early estimate = end of today; weekly = end of Sunday; monthly = end of this month, in the restaurant’s time zone.</p>
        <p>Stock now is the last count plus deliveries, less recorded waste, sales and transfers, and less the use expected since. Your recorded stock isn’t changed.</p>
        <p>Assumes the oldest dates are used first. Stock still left at its use-by counts as lost. Best-before dates don’t remove stock, held stock is left out, and deliveries you haven’t received aren’t included.</p>
        <p>Estimates become less certain 2 days after a count and stop after 7.</p>
      </details>
    </> : <p className={styles.predictionNote}>{outlook.state === "unavailable" ? reasons[outlook.reason] : ""}</p>}
    </div>
  </section>;
}
