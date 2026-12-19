import type { split } from "@/lib/stock/surplus-list";
import { outlookAmount } from "./consumption-format";
import styles from "./surplus.module.css";

type Parts = ReturnType<typeof split>;
const keys = ["used", "kept", "spare"] as const;

/** One bar for where the stock is expected to go. The same numbers are always given as text. */
export function SurplusBar({ parts, unit, unsure, large }: { parts: Parts; unit: string; unsure?: boolean; large?: boolean }) {
  const total = Number(parts.stock) || 1;
  const labels = { used: "Likely used", kept: unsure ? "May be left over" : "Kept back for busy days", spare: "Safe to give away" };
  const shown = keys.filter(key => key === "used" || Number(parts[key]) > 0);
  return <span className={styles.where} data-large={large}>
    <span className={styles.bar} aria-hidden="true">{keys.map(key => <span key={key} data-part={key} data-unsure={unsure} style={{ width: `${Number(parts[key]) / total * 100}%` }} />)}</span>
    {large ? <dl className={styles.legend}>{shown.map(key => <div key={key}><dt><i data-part={key} data-unsure={unsure} aria-hidden="true" />{labels[key]}</dt><dd>{outlookAmount(parts[key], unit)}</dd></div>)}</dl>
      : <small>{outlookAmount(parts.stock, unit)} in stock · {outlookAmount(parts.used, unit)} likely used</small>}
  </span>;
}
