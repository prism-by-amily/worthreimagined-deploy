"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, BrainCircuit, CalendarClock, ChevronRight, ClipboardCheck, GraduationCap, Search, ShieldCheck, TrendingUp, X } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { formatMoney } from "@/lib/dashboard/format";
import { deadlineDay } from "@/lib/stock/outlook-list";
import { SURPLUS_PREVIEW_DAYS } from "@/lib/stock/surplus";
import { busyLevels, notices, openPlan, selectSurplus, spareValue, split, surplusGroups, trackRecord, type BusyLevel, type Notice, type SurplusGroup, type SurplusItem, type SurplusView } from "@/lib/stock/surplus-list";
import { outlookAmount } from "./consumption-format";
import { IngredientIllustration } from "./ingredient-illustration";
import { SurplusBar } from "./surplus-bar";
import { BusyControl } from "./surplus-busy";
import { SurplusDetails, type PlanAccess } from "./surplus-details";
import { daysAgo, doubt, groupText, noticeText } from "./surplus-text";
import outlook from "./outlook.module.css";
import styles from "./surplus.module.css";

const PAGE = 25;
const icons: Record<Notice["kind"], typeof Search> = { first: CalendarClock, sturdy: ShieldCheck, growing: TrendingUp, count: ClipboardCheck, learning: GraduationCap };
const keyOf = (item: SurplusItem) => `${item.productId}/${item.unit}`;

/** The whole page once its data is loaded. Every choice here recalculates from that data, without a new request. */
export function SurplusBoard({ view, categories, timeZone, access, onSaved }: { view: SurplusView; categories: { id: string; name: string }[]; timeZone: string; access: PlanAccess; onSaved: () => void }) {
  const [level, setLevel] = useState<BusyLevel>(0);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [group, setGroup] = useState<SurplusGroup | "">("");
  const [shown, setShown] = useState(PAGE);
  const [selected, setSelected] = useState<string | null>(null);
  const { items, asOf } = view;
  const names = new Map(categories.map(item => [item.id, item.name])), nameOf = (item: SurplusItem) => names.get(item.categoryId ?? "") ?? "Uncategorised";
  const all = selectSurplus(items, { q: "", categoryId: "", group: "", level }), { rows, counts } = selectSurplus(items, { q: query, categoryId: category, group, level });
  const giving = all.rows.filter(row => row.now.group === "give"), value = spareValue(items, level, view.currency), record = trackRecord(items), seen = notices(items, level);
  const open = items.find(item => keyOf(item) === selected), visible = rows.slice(0, shown);
  const filter = (change: () => void) => { change(); setShown(PAGE); };
  const headline = giving.length ? `${giving.length} ${giving.length === 1 ? "ingredient has" : "ingredients have"} food to spare` : items.length ? "Nothing is safe to give away yet" : "Nothing is likely to be left over";
  const next = giving[0];

  return <>
    <section className={styles.brief} aria-labelledby="surplus-brief">
      <div className={styles.say}>
        <p className={styles.eyebrow}><BrainCircuit size={16} aria-hidden="true" />From your counts and use-by dates</p>
        <h2 id="surplus-brief" aria-live="polite">{headline}{giving.length > 0 && level > 0 && `, even if you’re ${busyLevels[level]}% busier`}</h2>
        <p>{next ? `The first use-by is ${next.item.name}, ${deadlineDay(next.now.at, timeZone)}.` : items.length ? `${items.length} ${items.length === 1 ? "ingredient" : "ingredients"} may have some left over. See what each one needs below.` : `All ${view.checked} ingredients with a forecast should be used before their use-by dates.`}</p>
      </div>
      {items.some(item => item.state === "ready") && <BusyControl level={level} onLevel={next => filter(() => setLevel(next))} />}
      <dl className={styles.facts}>
        <div><dt>Ingredients forecast</dt><dd>{view.checked}</dd></div>
        {giving.length > 0 && <div><dt>Cost of what’s spare</dt><dd>{value.money ? `About ${formatMoney(value.money)}` : "Not recorded"}{value.money && value.unknown > 0 && <small>{value.unknown} {value.unknown === 1 ? "batch has" : "batches have"} no cost</small>}</dd></div>}
        {record.tested > 0 && <div><dt>Tested on your past days</dt><dd>{Math.floor(record.passed / record.tested * 100)}% held<small>{record.passed} of {record.tested}</small></dd></div>}
      </dl>
    </section>

    {items.length > 0 && <>
      {seen.length > 0 && <section className={styles.notices} aria-labelledby="surplus-notices"><h2 id="surplus-notices">What stands out</h2><ul>{seen.map(notice => {
        const Icon = icons[notice.kind], { title, text } = noticeText(notice, level, asOf, timeZone);
        return <li key={notice.kind}><button type="button" data-kind={notice.kind} onClick={() => setSelected(keyOf(notice.item))}><span className={styles.noticeIcon}><Icon size={17} aria-hidden="true" /></span><span><strong>{title}</strong><small>{text}{notice.also > 0 && ` ${notice.also} more like this.`}</small></span><ArrowRight size={15} aria-hidden="true" /></button></li>;
      })}</ul></section>}

      <div className={styles.tiles} role="group" aria-label="Filter by what to do">{surplusGroups.filter(name => name !== "used").map(name => <button key={name} type="button" data-group={name} data-empty={counts[name] === 0} aria-pressed={group === name} onClick={() => filter(() => setGroup(group === name ? "" : name))}><strong>{counts[name]}</strong><span>{groupText[name].tile}</span></button>)}</div>

      <section className={outlook.panel} aria-label="Ingredients that may be left over">
        <div className={outlook.controls}>
          <div className={outlook.search}><Search size={17} aria-hidden="true" /><input aria-label="Search ingredients" placeholder="Search ingredients" value={query} maxLength={150} onChange={event => filter(() => setQuery(event.target.value))} />{query && <button type="button" aria-label="Clear search" onClick={() => filter(() => setQuery(""))}><X size={15} /></button>}</div>
          <select aria-label="Category" value={category} onChange={event => filter(() => setCategory(event.target.value))}><option value="">All categories</option>{categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
        </div>
        {!rows.length && <div className={outlook.empty}><strong>No ingredients match</strong><button type="button" className={outlook.link} onClick={() => filter(() => { setQuery(""); setCategory(""); setGroup(""); })}>Clear filters</button></div>}
        {surplusGroups.map(name => ({ name, list: visible.filter(row => row.now.group === name) })).filter(({ list }) => list.length).map(({ name, list }) => <section key={name} aria-label={groupText[name].title}>
          <div className={outlook.groupHead}><h2>{groupText[name].title}</h2><p>{groupText[name].hint}</p></div>
          <ul>{list.map(({ item, now }) => <li key={keyOf(item)}><button type="button" className={styles.row} data-group={name} onClick={() => setSelected(keyOf(item))}>
            <span className={styles.art}><IngredientIllustration name={item.name} /></span>
            <span className={styles.name}><strong>{item.name}</strong><small>{item.batches.length > 1 ? "First use-by" : "Use-by"} {deadlineDay(now.at, timeZone)}</small></span>
            <span className={styles.middle}>{item.state === "ready" ? <SurplusBar parts={split(item, item.batches, level)} unit={item.unit} unsure={item.batches.some(batch => batch.safe?.unproven)} />
              : item.state === "learning" ? <><span className={styles.progress} aria-hidden="true"><span style={{ width: `${Math.min(100, item.days / SURPLUS_PREVIEW_DAYS * 100)}%` }} /></span><small>{item.days} of {SURPLUS_PREVIEW_DAYS} days counted</small></>
              : <small>Counted {daysAgo(item.checkedAt, asOf)}</small>}</span>
            <span className={styles.result}>{name === "give" ? <><strong>{outlookAmount(now.spare, item.unit)}</strong><small>{item.batches.some(openPlan) ? "Plan in place" : item.batches.length > 1 ? `safe, over ${item.batches.length} batches` : "safe to give away"}</small></>
              : name === "used" ? <><strong>None left</strong><small>used in time</small></>
              : <><strong>≈ {outlookAmount(now.leftover, item.unit)}</strong><small>{name === "watch" ? doubt(item).short : "may be left over"}</small></>}</span>
            <ChevronRight size={16} aria-hidden="true" />
          </button></li>)}</ul>
        </section>)}
        {rows.length > 0 && <div className={outlook.foot}><span role="status">{visible.length} of {rows.length}</span>{rows.length > shown && <button type="button" className={outlook.link} onClick={() => setShown(shown + PAGE)}>Show more</button>}</div>}
      </section>
    </>}
    {view.waiting > 0 && <p className={outlook.uncounted}>{view.waiting} more {view.waiting === 1 ? "ingredient needs" : "ingredients need"} counting before it’s possible to say what may be left over. <Link href="/stock-reconciliation">Start a stock check</Link></p>}
    <p className={outlook.uncounted}>Amounts are estimates for food with a use-by date. Food with only a best-before date isn’t included.</p>

    <Dialog id="surplus-details" title="Surplus details" className={outlook.drawer} open={!!open} onClose={() => setSelected(null)}>
      {open && <SurplusDetails key={keyOf(open)} item={open} category={nameOf(open)} level={level} onLevel={setLevel} asOf={asOf} timeZone={timeZone} access={access} onSaved={onSaved} />}
    </Dialog>
  </>;
}
