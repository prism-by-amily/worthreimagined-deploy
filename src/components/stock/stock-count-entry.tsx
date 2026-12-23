"use client";

import { useId, useState } from "react";
import { Decimal } from "@/lib/inventory/quantities";
import { countFractions, countReference, countUnits, convertCount, defaultCountUnit, increaseReasons, isIncrease, validPhysicalCount, type IncreaseReason } from "@/lib/stock/count-entry";
import type { CountItem } from "@/lib/stock/views";
import { expiryDay } from "@/lib/stock/count-review";
import { amount, shortDate } from "./consumption-format";
import { signedAmount } from "./stock-check-review";
import styles from "./stock.module.css";

export function StockCountEntry({ item, value, reason, disabled, timeZone, onChange, onReason }: {
  item: CountItem; value: string; reason: IncreaseReason | null; disabled: boolean; timeZone: string; onChange: (value: string) => void; onReason: (reason: IncreaseReason) => void;
}) {
  const id = useId();
  const [unit, setUnit] = useState(() => defaultCountUnit(item));
  const [typed, setTyped] = useState<{ raw: string; canonical: string; unit: string } | null>(null);
  const [visual, setVisual] = useState<string | null>(null);
  // Staff count blind: no recorded amount, no comparison.
  const blind = item.expectedQuantity === null;
  const valid = validPhysicalCount(value, item);
  const higher = isIncrease(value, item), done = valid && (!higher || reason !== null);
  const reference = countReference(item);
  const choices = countFractions(item);
  const difference = valid && item.expectedQuantity !== null ? new Decimal(value).minus(item.expectedQuantity) : null;
  const shown = typed?.canonical === value && typed.unit === unit ? typed.raw : convertCount(value, item.unit, unit, false);
  const fill = valid && reference !== null && new Decimal(reference).gt(0) ? Math.max(0, Math.min(100, new Decimal(value).div(reference).mul(100).toNumber())) : 0;
  const scope = `${item.batch.product.name}, ${item.container?.serial ?? item.batch.manufacturerBatchNumber ?? item.batch.internalCode}, ${item.bucket.toLowerCase()}`;
  const batch = item.batch.manufacturerBatchNumber ?? item.batch.internalCode;
  const wasted = item.recordedWastage !== null && !new Decimal(item.recordedWastage).isZero();
  function choose(quantity: string, approximate = false) {
    setTyped(null);
    setVisual(approximate ? quantity : null);
    onChange(quantity);
  }
  return <article className={`${styles.quickCount} ${done ? styles.quickCountDone : ""}`} aria-labelledby={`${id}-title`}>
    <header className={styles.quickCountHeader}>
      <div><h4 id={`${id}-title`}>{item.container?.serial ?? `Batch ${batch}`}</h4><p>{item.container && <>Batch {batch} · </>}{item.effectiveDeadlineAt && expiryDay(item.effectiveDeadlineAt, timeZone) ? `Expires ${shortDate(new Date(Date.parse(item.effectiveDeadlineAt) - 1).toISOString(), timeZone)}` : "Expiry not recorded"}</p></div>
      <span className={`${styles.badge} ${item.bucket === "QUARANTINED" ? styles.warning : ""}`}>{item.bucket === "QUARANTINED" ? "Quarantined" : "Available"}</span>
    </header>
    <div className={styles.quickCountReading} data-blind={blind || undefined}>
      {!blind && <><div><span>Recorded</span><strong>{amount(item.expectedQuantity!, item.unit)}</strong></div>
      <span aria-hidden="true">→</span></>}
      <div><span>Left now</span><strong>{valid ? amount(value, item.unit) : value ? "Check amount" : "Not checked"}</strong></div>
    </div>
    <div className={styles.quickCountMeter} aria-hidden="true"><span style={{ width: `${fill}%` }} /></div>
    <fieldset disabled={disabled} className={styles.quickCountControls}>
      <legend className={styles.quickCountLegend}>How much is left?</legend>
      <div className={styles.quickCountMain}>
        {!blind && <button type="button" aria-label={`${scope}: same as recorded, ${amount(item.expectedQuantity!, item.unit)}`} aria-pressed={valid && new Decimal(value).eq(item.expectedQuantity!)} onClick={() => choose(item.expectedQuantity!)}>Same as recorded</button>}
        <button type="button" aria-label={`${scope}: empty`} aria-pressed={valid && new Decimal(value).isZero()} onClick={() => choose("0")}>Empty</button>
      </div>
      {choices.length > 0 && <>
        <p className={styles.quickCountReference}>{item.container ? `Of one full container (${amount(reference!, item.unit)})` : `Of the recorded ${amount(reference!, item.unit)}`} · visual estimate</p>
        <div className={styles.quickCountFractions}>
          {choices.map(choice => <button type="button" key={choice.label} aria-label={`${scope}: ${choice.label} left, ${amount(choice.quantity, item.unit)}`} aria-pressed={valid && new Decimal(value).eq(choice.quantity)} onClick={() => choose(choice.quantity, choice.fraction !== "1")}><strong>{choice.label}</strong><span>{amount(choice.quantity, item.unit)}</span></button>)}
        </div>
      </>}
      <div className={styles.quickCountExact}>
        <label htmlFor={`${id}-amount`}>Or enter amount left</label>
        <div><input id={`${id}-amount`} aria-label={`${scope}: amount left in ${unit}`} inputMode={item.unit === "EACH" ? "numeric" : "decimal"} value={shown} maxLength={24} placeholder="Amount left" aria-invalid={!!value && !valid} aria-describedby={value && !valid ? `${id}-error` : undefined} onChange={event => {
          const raw = event.target.value;
          const canonical = convertCount(raw, item.unit, unit, true);
          setTyped({ raw, canonical, unit }); setVisual(null); onChange(canonical);
        }} />
        {countUnits(item.unit).length > 1 ? <select aria-label={`${scope}: measurement unit`} value={unit} onChange={event => { setUnit(event.target.value); setTyped(null); }}>{countUnits(item.unit).map(option => <option key={option} value={option}>{option.toLowerCase()}</option>)}</select> : <span>{item.unit === "EACH" ? "pieces" : unit.toLowerCase()}</span>}</div>
      </div>
      {value && !valid && <p id={`${id}-error`} className={styles.quickCountError}>{item.unit === "EACH" ? "Enter a whole number of pieces." : "Enter a non-negative amount with up to six decimal places in the stock unit."}{item.container && ` Maximum ${amount(item.container.initialQuantity, item.unit)}.`}</p>}
      {higher && <div className={styles.quickCountHigher} role="group" aria-labelledby={`${id}-higher`}>
        <p id={`${id}-higher`} role="status"><strong>That’s {amount(difference!.toFixed(), item.unit)} more than recorded.</strong> Check the amount. If it’s right, say why:</p>
        <div>{(Object.keys(increaseReasons) as IncreaseReason[]).map(key => <button type="button" key={key} aria-pressed={reason === key} onClick={() => onReason(key)}>{increaseReasons[key]}</button>)}</div>
        <p>New delivery? Don’t count it here. Register it in Add stock so it gets its own use-by date.</p>
      </div>}
      <div className={styles.quickCountStatus}><span>{higher && !done ? "Needs a reason" : valid ? `${visual === value ? "Approximate count" : "Count entered"} ✓${difference && !difference.isZero() ? ` · ${signedAmount(difference.toFixed(), item.unit)}` : ""}` : "Needs a count"}</span><button type="button" disabled={!value} onClick={() => choose("")}>Clear</button></div>
    </fieldset>
    {(item.container && !choices.length || wasted) && <dl className={styles.quickCountFacts}>
      {wasted && <div><dt>Waste already deducted</dt><dd>{amount(item.recordedWastage!, item.unit)}</dd></div>}
      {item.container && !choices.length && <div><dt>Full container</dt><dd>{amount(item.container.initialQuantity, item.unit)}</dd></div>}
    </dl>}
  </article>;
}
