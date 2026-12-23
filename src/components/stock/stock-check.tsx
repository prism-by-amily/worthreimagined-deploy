"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowDown, Check, Search } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { confirmEmptyCounts, isIncrease, type IncreaseReason } from "@/lib/stock/count-entry";
import { countTotals, expiryDay, groupCounts } from "@/lib/stock/count-review";
import { label } from "@/lib/stock/domain";
import type { CheckView, Options } from "@/lib/stock/views";
import { amount } from "./consumption-format";
import { dateTime } from "./shared";
import { StatusBadge } from "./stock-check-list";
import { CountReview, CountTotals, signedAmount } from "./stock-check-review";
import { StockCountEntry } from "./stock-count-entry";
import shared from "./stock.module.css";
import styles from "./stock-check.module.css";

export type CheckAction = "SAVE" | "SUBMIT" | "APPROVE" | "CANCEL";
export type Reasons = Record<string, IncreaseReason | null>;
type Show = { mode: "all" | "todo" | "changed"; ids: ReadonlySet<string> };
const everything: Show = { mode: "all", ids: new Set() };
const savedCounts = (check: CheckView) => Object.fromEntries(check.items.map(item => [item.id, item.actualQuantity ?? ""]));
const savedReasons = (check: CheckView): Reasons => Object.fromEntries(check.items.map(item => [item.id, item.increaseReason ?? null]));
const steps = ["Count", "Approval", "Stock updated"];

export function StockCheck({ check, options, busy, error, notice, onChange, onClose }: {
  check: CheckView; options: Options; busy: boolean; error: string; notice: string;
  onChange: (action: CheckAction, counts: Record<string, string>, reasons: Reasons, notes: string) => Promise<void>; onClose: () => void;
}) {
  const [revision, setRevision] = useState(check.revision);
  const [counts, setCounts] = useState(() => savedCounts(check));
  const [reasons, setReasons] = useState(() => savedReasons(check));
  const [notes, setNotes] = useState(check.notes);
  const [show, setShow] = useState<Show>(everything);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [storage, setStorage] = useState("");
  const [expiry, setExpiry] = useState("");
  const [emptyUndo, setEmptyUndo] = useState<string[]>([]);
  const [confirming, setConfirming] = useState<"SUBMIT" | "APPROVE" | "CANCEL" | "LEAVE" | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  if (revision !== check.revision) {
    setRevision(check.revision); setCounts(savedCounts(check)); setReasons(savedReasons(check)); setNotes(check.notes); setEmptyUndo([]);
  }

  const counting = check.status === "DRAFT" && options.canWrite;
  const editable = counting && !busy;
  const dirty = counting && (notes !== check.notes || check.items.some(item => (counts[item.id] ?? "") !== (item.actualQuantity ?? "") || isIncrease(counts[item.id], item) && reasons[item.id] !== (item.increaseReason ?? null)));
  const totals = countTotals(check.items, counts);
  const remaining = totals.total - totals.counted;
  const unexplained = check.items.filter(item => isIncrease(counts[item.id], item) && !reasons[item.id]).length;
  // Staff count blind, so the manager approving explains any higher counts.
  const approving = check.status === "SUBMITTED" && options.canManage;
  const toExplain = approving ? check.items.filter(item => item.actualQuantity !== null && isIncrease(item.actualQuantity, item) && !reasons[item.id]).length : 0;
  const groups = groupCounts(check.items, counts);
  const visible = groups.map(group => ({ ...group, shown: group.lines.filter(({ item }) => {
    const day = expiryDay(item.effectiveDeadlineAt, options.timeZone);
    return (show.mode === "all" || show.ids.has(item.id)) && (!category || item.batch.product.categoryId === category) &&
      (!storage || item.storageLocationId === storage) && (!expiry || day !== null && day <= expiry) &&
      item.batch.product.name.toLowerCase().includes(search.trim().toLowerCase());
  }) })).filter(group => group.shown.length);
  const shownItems = visible.flatMap(group => group.shown.map(line => line.item));
  const emptyRows = shownItems.filter(item => item.recordedEmpty && !(counts[item.id] ?? "").trim());
  const filtered = show.mode !== "all" || !!(search || category || storage || expiry);
  const step = check.status === "DRAFT" ? 0 : check.status === "SUBMITTED" ? 1 : 3;

  // Return to the top when a check opens, is submitted, or closes.
  useEffect(() => { heading.current?.focus(); }, [check.status]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // Filter by the rows that matched when chosen. Otherwise a card would vanish
  // under someone's finger as soon as its first digit made the count valid.
  function filterBy(mode: Show["mode"]) {
    setShow({ mode, ids: new Set(groups.flatMap(group => group.lines)
      .filter(line => mode === "todo" ? !line.counted : line.difference !== null && Number(line.difference) !== 0).map(line => line.item.id)) });
  }
  function clearFilters() { setShow(everything); setSearch(""); setCategory(""); setStorage(""); setExpiry(""); }
  function goToNext() {
    const lines = groups.flatMap(group => group.lines);
    const next = (lines.find(line => !line.counted) ?? lines.find(({ item }) => isIncrease(counts[item.id], item) && !reasons[item.id]))?.item.id;
    if (!next) return;
    if (!shownItems.some(item => item.id === next)) clearFilters();
    requestAnimationFrame(() => {
      const card = document.getElementById(`count-${next}`);
      const group = card?.closest("details");
      if (group) group.open = true;
      card?.scrollIntoView({ block: "center" });
      card?.querySelector("button")?.focus({ preventScroll: true });
    });
  }
  function enterCount(id: string, value: string) { setEmptyUndo([]); setCounts(current => ({ ...current, [id]: value })); setReasons(current => ({ ...current, [id]: null })); }
  function confirmEmpty() { setEmptyUndo(emptyRows.map(item => item.id)); setCounts(current => confirmEmptyCounts(shownItems, current)); }
  function undoEmpty() {
    setCounts(current => ({ ...current, ...Object.fromEntries(emptyUndo.filter(id => current[id] === "0").map(id => [id, ""])) }));
    setEmptyUndo([]);
  }
  function proceed() {
    const action = confirming;
    setConfirming(null);
    if (action === "LEAVE") onClose();
    else if (action) void onChange(action, counts, reasons, notes);
  }
  const dialog = {
    SUBMIT: { title: "Submit these counts?", text: "Counts can’t be edited after this. Stock changes only when a manager approves.", action: "Submit counts", back: "Keep counting" },
    APPROVE: { title: "Approve this stock check?", text: "Recorded stock will change to match these counts. To correct it later, you’ll need a new check.", action: "Approve and update stock", back: "Go back" },
    CANCEL: { title: "Cancel this stock check?", text: "It will close permanently and recorded stock will stay as it is. Unsaved counts will be lost.", action: "Cancel stock check", back: "Keep it open" },
    LEAVE: { title: "Leave without saving?", text: "Counts you entered since the last save will be lost.", action: "Leave without saving", back: "Keep counting" },
  }[confirming ?? "LEAVE"];

  return <>
    <div className={styles.topRow}>
      <button type="button" className={styles.quiet} disabled={busy} onClick={() => dirty ? setConfirming("LEAVE") : onClose()}><ArrowLeft size={16} aria-hidden="true" />All stock checks</button>
      {options.canWrite && (check.status === "DRAFT" || check.status === "SUBMITTED") && <button type="button" className={styles.quiet} disabled={busy} onClick={() => setConfirming("CANCEL")}>Cancel check</button>}
    </div>
    {notice && !counting && <p className={styles.saved} role="status">{notice}</p>}
    <section className={`${shared.panel} ${styles.summary}`}>
      <div className={styles.summaryHead}>
        <div><h2 ref={heading} tabIndex={-1}>{groups.length === 1 ? groups[0].name : `${groups.length} ingredients`}</h2>
          <p>{check.approvedAt ? `Approved ${dateTime(check.approvedAt, options.timeZone)}` : check.submittedAt ? `Counted ${dateTime(check.submittedAt, options.timeZone)}` : `Started ${dateTime(check.createdAt, options.timeZone)}`}</p></div>
        <StatusBadge status={check.status} />
      </div>
      {check.status !== "CANCELLED" && <ol className={styles.steps}>{steps.map((name, index) =>
        <li key={name} data-state={index < step ? "done" : index === step ? "current" : "next"} aria-current={index === step ? "step" : undefined}>
          <span aria-hidden="true">{index < step ? <Check size={13} /> : index + 1}</span>{name}</li>)}</ol>}
      {!counting && <CountTotals totals={totals} />}
    </section>

    {counting ? <>
      <section className={styles.filters} aria-label="Find rows to count">
        <div className={styles.filterMain}>
          <div className={styles.segments} role="group" aria-label="Show rows">
            <button type="button" aria-pressed={show.mode === "all"} onClick={() => setShow(everything)}>All <span>{totals.total}</span></button>
            <button type="button" aria-pressed={show.mode === "todo"} onClick={() => filterBy("todo")}>To count <span>{remaining}</span></button>
            {!totals.blind && <button type="button" aria-pressed={show.mode === "changed"} onClick={() => filterBy("changed")}>Different <span>{totals.lower + totals.higher}</span></button>}
          </div>
          <label className={styles.search}><Search size={16} aria-hidden="true" /><input type="search" aria-label="Find an ingredient" placeholder="Find an ingredient" value={search} onChange={event => setSearch(event.target.value)} /></label>
        </div>
        <details className={styles.more}><summary>More filters{[category, storage, expiry].filter(Boolean).length ? ` · ${[category, storage, expiry].filter(Boolean).length} on` : ""}</summary>
          <div className={shared.toolbar}>
            <label className={shared.field}>Category<select value={category} onChange={event => setCategory(event.target.value)}><option value="">All categories</option>{options.categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className={shared.field}>Storage<select value={storage} onChange={event => setStorage(event.target.value)}><option value="">All storage</option>{options.storage.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className={shared.field}>Expires on or before<input type="date" value={expiry} onChange={event => setExpiry(event.target.value)} /></label>
          </div>
        </details>
        <details className={styles.more}><summary>Counting tips</summary>
          {totals.blind
            ? <ul><li>Available and quarantined stock are counted separately.</li><li>Count what you see. A manager compares it with the records.</li><li>Fractions of a container use its full size.</li><li>If stock is delivered or moved while you count, this check can’t be submitted. Cancel it and start again.</li></ul>
            : <ul><li>Available and quarantined stock are counted separately.</li><li>Fractions of a container use its full size. For loose stock, they use the recorded amount.</li><li>Waste you’ve already recorded is deducted from the recorded amount.</li><li>If stock is delivered or moved while you count, this check can’t be submitted. Cancel it and start again.</li></ul>}
        </details>
      </section>
      {(emptyRows.length > 0 || emptyUndo.length > 0) && <div className={styles.emptyRows}>
        {emptyUndo.length > 0 ? <p role="status">{emptyUndo.length} confirmed as empty.</p> : <p><strong>{emptyRows.length} {emptyRows.length === 1 ? "row is" : "rows are"} already recorded as empty.</strong> Check there is none left, then confirm together.</p>}
        <button type="button" className={`${shared.button} ${shared.secondary}`} disabled={!editable} onClick={emptyUndo.length ? undoEmpty : confirmEmpty}>{emptyUndo.length ? "Undo" : "Confirm empty"}</button>
      </div>}
      {visible.map(group => <details key={group.key} open className={styles.group}>
        <summary><h3>{group.name}</h3>
          <span className={styles.groupFacts}>{group.left === null ? group.recorded === null ? null : `${amount(group.recorded, group.unit)} recorded` : <>{amount(group.left, group.unit)} left{group.difference !== null && <b>{signedAmount(group.difference, group.unit)}</b>}</>}</span>
          <span className={styles.groupCount} data-done={group.counted === group.lines.length}>{group.counted === group.lines.length && <Check size={13} aria-hidden="true" />}{group.counted} of {group.lines.length} counted</span>
        </summary>
        <div className={styles.cards}>{group.shown.map(({ item }) => <div key={`${check.revision}/${item.id}`} id={`count-${item.id}`}>
          <StockCountEntry item={item} value={counts[item.id] ?? ""} reason={reasons[item.id] ?? null} disabled={!editable} timeZone={options.timeZone} onChange={value => enterCount(item.id, value)} onReason={reason => setReasons(current => ({ ...current, [item.id]: reason }))} />
        </div>)}</div>
      </details>)}
      {!visible.length && <div className={styles.empty}><p>{show.mode === "todo" && !remaining ? "Everything is counted." : "No rows match."}</p>{filtered && <button type="button" className={styles.quiet} onClick={clearFilters}>Show all rows</button>}</div>}
    </> : <CountReview groups={groups} timeZone={options.timeZone} reasons={reasons} onReason={approving && !busy ? (id, reason) => setReasons(current => ({ ...current, [id]: reason })) : undefined} />}

    {(counting || check.notes) && <section className={shared.panel}>{counting
      ? <label className={shared.field}>Notes for the manager (optional)<textarea rows={2} value={notes} onChange={event => setNotes(event.target.value)} maxLength={1000} disabled={!editable} /></label>
      : <><h2>Notes</h2><p className={styles.notes}>{check.notes}</p></>}</section>}
    <details className={styles.activity}><summary>Activity</summary>
      <ul>{check.events.map(event => <li key={event.id}><strong>{label(event.action)}</strong> {dateTime(event.recordedAt, options.timeZone)} <span>by {event.recordedBy}</span></li>)}</ul>
      <p>Check reference: {check.id}</p>
    </details>

    <div className={styles.dock}>
      {error && <p className={shared.error} role="alert">{error}</p>}
      {(counting || check.status === "SUBMITTED") && <div className={styles.dockRow}>
        {counting ? <div className={styles.progress}>
          <strong>{remaining ? `${totals.counted} of ${totals.total} counted` : unexplained ? `${unexplained} higher than recorded` : "Everything counted"}</strong>
          <progress value={totals.counted} max={totals.total} aria-label="Rows counted" />
          <span role="status">{busy ? "Saving…" : dirty ? "Unsaved changes" : notice || "No unsaved changes"}</span>
        </div> : <p>{!options.canManage ? "Waiting for a manager to approve." : toExplain ? `Say why ${toExplain === 1 ? "1 count is" : `${toExplain} counts are`} higher than recorded before approving.` : "Check the differences before approving."}</p>}
        <div className={styles.dockActions}>
          {counting && <button type="button" className={`${shared.button} ${shared.secondary}`} disabled={busy || !dirty} onClick={() => void onChange("SAVE", counts, reasons, notes)}>Save draft</button>}
          {counting && (remaining || unexplained
            ? <button type="button" className={shared.button} disabled={busy} onClick={goToNext}>{remaining ? "Next to count" : "Check higher amount"}<ArrowDown size={16} aria-hidden="true" /></button>
            : <button type="button" className={shared.button} disabled={busy} onClick={() => setConfirming("SUBMIT")}>Submit counts</button>)}
          {approving && <button type="button" className={shared.button} disabled={busy || toExplain > 0} onClick={() => setConfirming("APPROVE")}>Approve</button>}
        </div>
      </div>}
    </div>

    <Dialog open={confirming !== null} onClose={() => setConfirming(null)} id="stock-check-confirm" title={dialog.title}>
      <p className="app-dialog-description">{dialog.text}</p>
      {(confirming === "SUBMIT" || confirming === "APPROVE") && <CountTotals totals={totals} />}
      <div className={styles.dialogActions}>
        <button type="button" className={`${shared.button} ${shared.secondary}`} onClick={() => setConfirming(null)}>{dialog.back}</button>
        <button type="button" className={`${shared.button} ${confirming === "CANCEL" || confirming === "LEAVE" ? styles.danger : ""}`} onClick={proceed}>{dialog.action}</button>
      </div>
    </Dialog>
  </>;
}
