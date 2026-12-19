import Link from "next/link";
import { deadlineDay } from "@/lib/stock/outlook-list";
import type { DatedStock, StockOutlook } from "@/lib/stock/outlook";
import type { SurplusAdvice } from "@/lib/stock/surplus";
import { amount, outlookAmount } from "./consumption-format";
import { SafeBatch, SafeStatus } from "./safe-amount";
import styles from "./outlook.module.css";

/** Which batches need a decision, with a route to plan one. Nothing here changes stock. */
export function ExpiryRisk({ name, outlook, surplus, unit, timeZone, sample }: { name: string; outlook: StockOutlook; surplus: SurplusAdvice | null; unit: string; timeZone: string; sample?: boolean }) {
  const likely = outlook.state === "ready" ? outlook.losses.filter(loss => loss.likely) : [];
  const notes = [
    Number(outlook.held) > 0 && `${amount(outlook.held, unit)} is on hold and left out.`,
    Number(outlook.undated) > 0 && `${outlookAmount(outlook.undated, unit)} has no known date, so it can’t be checked for expiry.`,
    outlook.pastBestBefore.length > 0 && `${outlookAmount(outlook.pastBestBefore.reduce((total, row) => total + Number(row.quantity), 0).toFixed(6), unit)} is past its best-before date. Check its quality.`,
  ].filter(Boolean);
  const safe = (row: DatedStock) => {
    const batch = surplus?.state === "ready" && surplus.batches.find(item => item.code === row.code && item.at === row.at);
    return batch ? <SafeBatch batch={batch} unit={unit} sample={sample} /> : null;
  };
  const lines = (rows: DatedStock[], before: string) => <ul>{rows.map(row => <li key={`${row.code}/${row.at}`}>
    <strong>{outlookAmount(row.quantity, unit)}</strong><span>{before} {deadlineDay(row.at, timeZone)}</span><small>Batch {row.code}</small>{safe(row)}</li>)}</ul>;
  if (!likely.length && !outlook.expired.length) return notes.length ? <p className={styles.riskNotes}>{notes.join(" ")}</p> : null;
  const codes = [...new Set([...outlook.expired, ...likely].map(row => row.code))];
  return <section className={styles.risk} aria-label={`${name} expiry warnings`}>
    {outlook.expired.length > 0 && <div data-tone="past"><h4>Past its use-by. Don’t use it.</h4>{lines(outlook.expired, "use-by was")}</div>}
    {likely.length > 0 && <div><h4>Likely to expire unused</h4>{lines(likely, "may be left over at its use-by,")}<SafeStatus surplus={surplus} /></div>}
    {!sample && <Link href={`/expiry-management?q=${encodeURIComponent(codes.length === 1 ? codes[0] : name)}`}>Plan an action</Link>}
    {notes.length > 0 && <p className={styles.riskNotes}>{notes.join(" ")}</p>}
  </section>;
}
