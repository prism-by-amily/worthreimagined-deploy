"use client";

import Link from "next/link";
import { Check, ClipboardCheck, Scale, ShieldCheck, TrendingUp, Wheat } from "lucide-react";
import { allergenWarnings, productAllergensHref } from "@/lib/allergens/allergens";
import { deadlineDay } from "@/lib/stock/outlook-list";
import { SURPLUS_PREVIEW_DAYS } from "@/lib/stock/surplus";
import { busyLevels, left, openPlan, spare, split, useUp, type BusyLevel, type SurplusBatch, type SurplusItem } from "@/lib/stock/surplus-list";
import { outlookAmount } from "./consumption-format";
import { IngredientIllustration } from "./ingredient-illustration";
import { BusyControl } from "./surplus-busy";
import { SurplusBar } from "./surplus-bar";
import { GiveForm } from "./surplus-give";
import { days, daysAgo, doubtText, planText } from "./surplus-text";
import styles from "./surplus.module.css";

export type PlanAccess = { locationId: string | null; canManage: boolean };
type Props = { item: SurplusItem; category: string; level: BusyLevel; onLevel: (level: BusyLevel) => void; asOf: string; timeZone: string; access: PlanAccess; onSaved: () => void };

export function SurplusDetails({ item, category, level, onLevel, asOf, timeZone, access, onSaved }: Props) {
  return <div className={styles.details}>
    <header className={styles.who}><span className={styles.art}><IngredientIllustration name={item.name} /></span><div><h3>{item.name}</h3><p>{category} · Counted {daysAgo(item.checkedAt, asOf)}</p></div></header>
    {item.state === "ready" && <BusyControl level={level} onLevel={onLevel} />}
    {item.state === "learning" && <Learning item={item} />}
    {item.state === "count_again" && <div className={styles.step}><h4>Count it to find out what’s spare</h4><p>The last count is over 2 days old. Too much may have changed since then to promise any of it.</p><Link className={styles.action} href="/stock-reconciliation"><ClipboardCheck size={16} aria-hidden="true" />Start a stock check</Link></div>}
    {item.batches.map(batch => <Batch key={`${batch.code}/${batch.at}`} {...{ item, batch, level, asOf, timeZone, access, onSaved }} />)}
  </div>;
}

function Learning({ item }: { item: SurplusItem }) {
  const need = Math.max(1, SURPLUS_PREVIEW_DAYS - item.days);
  return <div className={styles.step}><h4>Still learning how you use it</h4><p>{item.days} of {SURPLUS_PREVIEW_DAYS} days counted. {days(need)} more of regular counts will show a first amount.</p>
    <span className={styles.progress} aria-hidden="true"><span style={{ width: `${Math.min(100, item.days / SURPLUS_PREVIEW_DAYS * 100)}%` }} /></span></div>;
}

function Batch({ item, batch, level, asOf, timeZone, access, onSaved }: Omit<Props, "category" | "onLevel"> & { batch: SurplusBatch }) {
  const { safe } = batch, unit = item.unit, amount = spare(batch, level), leftover = left(batch, level), plan = openPlan(batch);
  const free = Number(amount) > 0, over = Number(leftover) > 0, { days: until, needed } = useUp(item, batch, level, asOf), parts = split(item, [batch], level);
  // Only opened or held stock is short of what the forecast would allow.
  const limited = !!safe && safe.unproven === null && Number(safe.levels[level].quantity) > Number(amount);
  const most = busyLevels.findLastIndex((_, index) => Number(spare(batch, index as BusyLevel)) > 0);
  // Forecasts say what is spare, not what is safe to eat.
  const held = batch.allergens !== null && batch.allergens !== "CONFIRMED";
  const manage = `/expiry-management?${new URLSearchParams({ q: batch.code })}`;
  return <article className={styles.batch} aria-label={`Batch ${batch.code}`}>
    <header><h4>Use-by {deadlineDay(batch.at, timeZone)}</h4><small>Batch {batch.code}</small></header>
    {!safe ? <p className={styles.verdict}><strong>About {outlookAmount(leftover, unit)}</strong> may be left over</p> : <>
      <p className={styles.verdict} data-good={free && !held} aria-live="polite">{free ? <><strong>{outlookAmount(amount, unit)}</strong> {held ? "spare, but its allergens need checking first" : "safe to give away"}</> : over ? <><strong>None</strong> to give away yet</> : <><strong>All used</strong> in time if you’re this busy</>}</p>
      <SurplusBar parts={parts} unit={unit} unsure={safe.unproven !== null} large />
      <h5>Why</h5>
      <ul className={styles.why}>
        {over && needed !== null && <li><Scale size={16} aria-hidden="true" /><span>At this pace the batch would take <strong>{days(needed)}</strong> to use up. Its use-by is in <strong>{days(until)}</strong>.</span></li>}
        {free && Number(parts.kept) > 0 && <li><ShieldCheck size={16} aria-hidden="true" /><span><strong>{outlookAmount(parts.kept, unit)}</strong> stays back in case the next few days are busier than average.</span></li>}
        {most >= 0 && <li><TrendingUp size={16} aria-hidden="true" /><span>{most === 0 ? "Spare only if trade stays as usual." : <>Some is still spare if you’re up to <strong>{busyLevels[most]}% busier</strong>.</>}</span></li>}
        {free && held && <li><Wheat size={16} aria-hidden="true" /><span>{allergenWarnings[batch.allergens as keyof typeof allergenWarnings]}, so it can’t be offered yet. {access.canManage && <Link href={productAllergensHref(item.productId)}>Check allergens</Link>}</span></li>}
        {!free && over && <li><ShieldCheck size={16} aria-hidden="true" /><span>{safe.unproven ? doubtText[safe.unproven].long : limited ? "What’s spare is opened or on hold, so it can’t be planned for giving away." : "On busier days than usual, the kitchen could use it all."}</span></li>}
      </ul>
      {safe.tested > 0 && <div className={styles.record}>
        <h5>Checked against your own past</h5>
        <span className={styles.ticks} aria-hidden="true">{[...safe.record].map((held, index) => <i key={index} data-held={held === "1"} />)}</span>
        <p>Tested on past days, the limit held <strong>{safe.passed} of {safe.tested}</strong> times. Each test used only what was known then.</p>
      </div>}
    </>}
    {plan ? <div className={styles.plan}><Check size={16} aria-hidden="true" /><p><strong>{outlookAmount(plan.quantity, unit)}</strong> of this batch is planned {planText[plan.kind]}.{plan.kind === "REDISTRIBUTE" && safe && Number(plan.quantity) > Number(amount) && <> <strong>That’s more than is spare{level > 0 ? ` if you’re ${busyLevels[level]}% busier` : " now"}.</strong></>}</p>
      <div>{plan.kind === "REDISTRIBUTE" && <Link className={styles.action} href="/redistribution">Create the offer</Link>}<Link className={styles.quiet} href={manage}>Manage plan</Link></div></div>
      : free && access.canManage ? <GiveForm {...{ item, batch, level, asOf, timeZone, onSaved }} locationId={access.locationId} />
      : free ? <p className={styles.fine}>A manager can plan to give this away.</p>
      : over && batch.id && <Link className={styles.quiet} href={manage}>Plan to use it first, prepare or freeze it</Link>}
  </article>;
}
