"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Temporal } from "@js-temporal/polyfill";
import { ClipboardList } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { inventoryRequest, messageFor } from "@/components/inventory/client-api";
import { localReceivedAt } from "@/lib/inventory/deadlines";
import { Decimal } from "@/lib/inventory/quantities";
import { stockDate, stockQuantity } from "@/lib/inventory/listing";
import { actionKinds, actionStatuses, actionLabel, actionStatusLabel, closedAction, type ActionKind, type ActionStatus, type ActionView } from "@/lib/expiry/actions";
import { printedDateStatus, type ExpiryItem } from "@/lib/expiry/presentation";
import styles from "./expiry.module.css";

type History = { revision: number; kind: ActionKind; status: ActionStatus; notes: string; quantity: string; recordedAt: string }[];

export function ExpiryActionButton({ item, locationId, timeZone, canManage, available, give = null }: { item: ExpiryItem; locationId: string; timeZone: string; canManage: boolean; available: boolean; give?: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [plan, setPlan] = useState(item.action);
  const [history, setHistory] = useState<History>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const request = useRef<{ body: string; key: string } | null>(null);
  const generation = useRef(0);
  const busy = useRef(false);
  async function show() {
    const current = ++generation.current;
    setOpen(true); setLoading(true); setLoaded(false); setError(""); setMessage("");
    try {
      const result = await inventoryRequest<{ plan: ActionView | null; history: History }>(`/api/expiry-actions/${item.id}`);
      if (current === generation.current) { setPlan(result.plan); setHistory(result.history); setLoaded(true); }
    } catch (cause) { if (current === generation.current) setError(messageFor(cause)); }
    finally { if (current === generation.current) setLoading(false); }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const form = new FormData(event.currentTarget);
    setError(""); setMessage("");
    try {
      const status = String(form.get("status")) as ActionStatus;
      const closing = closedAction(status) && plan;
      const fields = { expectedLocationId: locationId, expectedRevision: plan?.revision ?? 0,
        kind: closing ? plan.kind : String(form.get("kind")), status,
        quantity: closing ? plan.quantity : String(form.get("quantity")),
        dueAt: closing ? plan.dueAt : localReceivedAt(String(form.get("dueAt")), timeZone), notes: String(form.get("notes")),
      };
      const body = JSON.stringify(fields);
      if (request.current?.body !== body) request.current = { body, key: crypto.randomUUID() };
      busy.current = true; setPending(true);
      const result = await inventoryRequest<{ plan: ActionView }>(`/api/expiry-actions/${item.id}`, { method: "POST", body: JSON.stringify({ ...fields, requestKey: request.current.key }) });
      setPlan(result.plan); setMessage("Action plan saved."); router.refresh();
      const detail = await inventoryRequest<{ history: History }>(`/api/expiry-actions/${item.id}`).catch(() => null);
      if (detail) setHistory(detail.history);
    } catch (cause) { setError(messageFor(cause)); }
    finally { busy.current = false; setPending(false); }
  }
  const current = item.action;
  // A forecast amount can only fill in a new plan; it never replaces a manager's own.
  const suggestion = give && (!current || closedAction(current.status)) && new Decimal(item.eligible).gt(0) ? Decimal.min(give, item.eligible).toFixed() : null;
  return <div className={styles.actionCell}>
    <Button type="button" variant={suggestion && canManage ? "default" : "outline"} disabled={!available} onClick={show} aria-haspopup="dialog" aria-controls={`expiry-action-${item.id}`}><ClipboardList size={14} aria-hidden="true" />{canManage ? suggestion ? `Plan to give away ${stockQuantity(suggestion, item.unit)}` : current ? "Manage plan" : "Take action" : "View plan"}</Button>
    <Dialog open={open} onClose={() => { generation.current++; setOpen(false); }} id={`expiry-action-${item.id}`} title={canManage ? "Stock action plan" : "View stock action plan"} className={styles.actionDialog}>
      <p className={styles.actionProduct}>{item.name}<span>Batch {item.manufacturerBatchNumber ?? item.code}</span></p>
      <p className={styles.actionHint}>{stockQuantity(item.remaining, item.unit)} recorded · {stockQuantity(item.eligible, item.unit)} accepted stock available for planning</p>
      {loading ? <p role="status" className={styles.actionHint}>Loading the latest plan…</p> : !loaded ? <Button type="button" variant="outline" onClick={show}>Retry loading plan</Button> : canManage ? <ActionForm key={plan?.revision ?? 0} item={item} plan={plan} give={!plan || closedAction(plan.status) ? suggestion : null} timeZone={timeZone} pending={pending} onSubmit={save} /> : plan ? <p className={styles.actionHint}>{actionLabel(plan.kind)} · {actionStatusLabel(plan.status)} · {stockQuantity(plan.quantity, item.unit)}<br />Due {stockDate(plan.dueAt, timeZone, true)}<br />{plan.notes}</p> : <p className={styles.actionHint}>No manager action plan has been recorded.</p>}
      {error && <p className={styles.actionError} role="alert">{error}</p>}
      {message && <p className={styles.actionSuccess} role="status">{message}</p>}
      {plan?.kind === "REDISTRIBUTE" && <Link className={styles.queueLink} href="/redistribution">Open redistribution plans →</Link>}
      {history.length > 0 && <details className={styles.actionHistory}><summary>Action history · latest {history.length} updates</summary><ol>{history.map((entry) => <li key={entry.revision}><strong>{actionLabel(entry.kind)} · {actionStatusLabel(entry.status)}</strong><span>{stockQuantity(entry.quantity, item.unit)} · {stockDate(entry.recordedAt, timeZone, true)}</span><p>{entry.notes}</p></li>)}</ol></details>}
    </Dialog>
  </div>;
}

function ActionForm({ item, plan, give, timeZone, pending, onSubmit }: { item: ExpiryItem; plan: ActionView | null; give: string | null; timeZone: string; pending: boolean; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  const [status, setStatus] = useState<ActionStatus>(plan && !closedAction(plan.status) ? plan.status : "PLANNED");
  const [now] = useState(() => Date.now());
  const tone = printedDateStatus(item.dateType, item.printedExpiryDate, new Date(now).toISOString(), timeZone).tone;
  const reviewOnly = tone === "unknown" || tone === "review" || item.eligible === "0";
  const allowed = tone === "expired" ? ["DISPOSE"] : reviewOnly ? ["REVIEW", "DISPOSE"] : actionKinds.map((kind) => kind.value);
  const [kind, setKind] = useState<ActionKind>(give && allowed.includes("REDISTRIBUTE") ? "REDISTRIBUTE" : plan && allowed.includes(plan.kind) ? plan.kind : allowed[0] as ActionKind);
  const closing = Boolean(plan && closedAction(status));
  const cutoff = item.printedDeadlineAt ? Date.parse(item.printedDeadlineAt) : now + 14_400_000;
  const suggested = new Date(now + Math.max(120_000, Math.min(7_200_000, (cutoff - now) / 2))).toISOString();
  const local = (value: string) => Temporal.Instant.from(value).toZonedDateTimeISO(timeZone).toPlainDateTime().toString({ smallestUnit: "minute" });
  return <form onSubmit={onSubmit} className={styles.actionForm}>
    <fieldset disabled={pending}>
      <label>Action<select name="kind" value={closing ? plan!.kind : kind} onChange={(event) => setKind(event.target.value as ActionKind)} disabled={closing}>{actionKinds.map((option) => <option key={option.value} value={option.value} disabled={!closing && !allowed.includes(option.value)}>{option.label}</option>)}</select></label>
      <label>Status<select name="status" value={status} onChange={(event) => setStatus(event.target.value as ActionStatus)}>{actionStatuses.filter((option) => plan && !closedAction(plan.status) || option.value === "PLANNED").map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      <label>Planned quantity ({item.unit.toLowerCase()})<input name="quantity" type="number" min={item.unit === "EACH" ? "1" : "0.000001"} step={item.unit === "EACH" ? "1" : "0.000001"} defaultValue={give ?? plan?.quantity ?? (kind === "REVIEW" || kind === "DISPOSE" ? item.remaining : item.eligible)} required disabled={closing} /></label>
      <label>Action deadline ({timeZone})<input name="dueAt" type="datetime-local" defaultValue={local(give ? suggested : plan?.dueAt ?? suggested)} required disabled={closing} /></label>
      <label className={styles.actionFull}>Next steps / outcome<textarea name="notes" rows={3} minLength={3} maxLength={1000} defaultValue={plan && !closedAction(plan.status) ? plan.notes : give ? `Forecast says ${stockQuantity(give, item.unit)} is safe to give away.` : ""} required placeholder="Who will arrange this, where it should go, and what needs checking…" /></label>
    </fieldset>
    <p className={styles.actionHint}>This records a manager plan and its progress. Stock quantities and dates stay unchanged. Redistribution still needs an agreed recipient, safety checks and a recorded handover; no offer is published or message sent.</p>
    {kind === "FREEZE" || kind === "PREPARE" ? <p className={styles.actionHint}>Follow your approved handling, cooling/freezing and labelling procedure. Saving this plan does not extend the food’s shelf life.</p> : null}
    <div className={styles.actionFooter}><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save action plan"}</Button></div>
  </form>;
}
