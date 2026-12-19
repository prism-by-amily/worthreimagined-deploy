"use client";
import Link from "next/link";
import { Decimal } from "@/lib/inventory/quantities";
import { label } from "@/lib/stock/domain";
import type { ObservationView } from "@/lib/stock/views";
import { dateTime } from "./shared";
import { amount, outlookAmount, periodLabel } from "./consumption-format";
import styles from "./stock.module.css";

export function ConsumptionCard({ observation: o, timeZone, grouped = false, embedded = false }: { observation: ObservationView; timeZone: string; grouped?: boolean; embedded?: boolean }) {
  const baseline = o.dataQuality === "BASELINE";
  const review = o.dataQuality === "NEEDS_REVIEW";
  const total = new Decimal(o.totalConsumptionQuantity ?? 0);
  const recorded = new Decimal(o.directlyRecordedQuantity);
  const extra = new Decimal(o.estimatedConsumptionQuantity ?? 0);
  const canSplit = !baseline && !review && total.gt(0) && recorded.gte(0) && extra.gte(0);
  const recordedPercent = canSplit ? recorded.div(total).mul(100).toNumber() : 0;
  const status = baseline ? "First count" : review ? "Needs review" : "Estimated";

  const Container = embedded ? "div" : "article";
  return <Container className={embedded ? styles.usageEmbedded : styles.usageCard} aria-label={`${o.product.name} · ${periodLabel(o.startAt, o.endAt, timeZone)} · ${status}`}>
    <header className={styles.usageCardHeader}>
      <div>{embedded ? <p title={`${dateTime(o.startAt, timeZone)} → ${dateTime(o.endAt, timeZone)}`}>{periodLabel(o.startAt, o.endAt, timeZone)}</p> : grouped ? <h5 title={`${dateTime(o.startAt, timeZone)} → ${dateTime(o.endAt, timeZone)}`}>{periodLabel(o.startAt, o.endAt, timeZone)}</h5> : <><h3>{o.product.name}</h3><p title={`${dateTime(o.startAt, timeZone)} → ${dateTime(o.endAt, timeZone)}`}>{periodLabel(o.startAt, o.endAt, timeZone)}</p></>}</div>
      <span className={`${styles.badge} ${review ? styles.warning : ""}`}>{status}</span>
    </header>
    <div className={styles.usageHeadline}>
      <strong>{baseline ? amount(o.closingQuantity, o.unit) : review ? "—" : amount(o.totalConsumptionQuantity, o.unit)}</strong>
      <span>{baseline ? "Counted · check again for usage" : review ? "Usage needs checking" : "Used · estimated"}</span>
    </div>
    {!baseline && !review && <>
      <div className={styles.usageSplit}>
        <div><span><i className={styles.recordedDot}/>Recorded</span><strong>{amount(o.directlyRecordedQuantity, o.unit)}</strong></div>
        <div><span><i className={styles.estimatedDot}/>Extra estimate</span><strong>{amount(o.estimatedConsumptionQuantity, o.unit)}</strong></div>
      </div>
      {canSplit && <div className={styles.usageSplitBar} aria-hidden="true"><span style={{ width: `${recordedPercent}%` }}/></div>}
    </>}
    {!baseline && <dl className={styles.usageFacts}>
      <div><dt>Left</dt><dd>{amount(o.closingQuantity, o.unit)}</dd></div>
      <div><dt>Waste / expiry</dt><dd>{amount(o.wastageQuantity, o.unit)}</dd></div>
    </dl>}
    {o.stockout && <span className={`${styles.badge} ${styles.warning}`}>Stockout flagged</span>}
    <details className={styles.usageDetails}>
      <summary>{review ? "See issues" : "How it adds up"}</summary>
      {!baseline && <dl>
        <div><dt>Opening</dt><dd>{amount(o.openingQuantity, o.unit)}</dd></div>
        <div><dt>+ Incoming</dt><dd>{amount(o.incomingQuantity, o.unit)}</dd></div>
        <div><dt>− Left</dt><dd>{amount(o.closingQuantity, o.unit)}</dd></div>
        <div><dt>− Other outgoing</dt><dd>{amount(o.nonConsumptionQuantity, o.unit)}</dd></div>
        <div><dt>= Usage estimate</dt><dd>{amount(o.totalConsumptionQuantity, o.unit)}</dd></div>
        <div><dt>Period avg / day</dt><dd>{review || o.stockout ? "Needs review" : o.durationSeconds < 86400 ? "Needs a full day of checks" : o.averageDailyConsumption === null ? "—" : outlookAmount(o.averageDailyConsumption, o.unit)}</dd></div>
        <div><dt>Stock difference</dt><dd>{o.estimatedConsumptionQuantity === null ? "—" : amount(extra.negated().toFixed(), o.unit)}</dd></div>
      </dl>}
      <p>Last check: {dateTime(o.endAt, timeZone)}</p>
      {o.qualityFlags.length > 0 && <ul>{o.qualityFlags.map(flag => <li key={flag}>{label(flag)}</li>)}</ul>}
      <Link href="/stock-reconciliation">View stock checks →</Link>
      <p className={styles.muted}>Source {o.reconciliationId.slice(0, 8)}</p>
    </details>
  </Container>;
}
