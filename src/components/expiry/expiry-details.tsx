"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Temporal } from "@js-temporal/polyfill";
import { ClipboardList } from "lucide-react";
import { Button } from "@/components/ui/button";
import { inventoryRequest, messageFor } from "@/components/inventory/client-api";
import { IngredientIllustration } from "@/components/stock/ingredient-illustration";
import outlook from "@/components/stock/outlook.module.css";
import { actionKinds, actionStatuses, actionLabel, actionStatusLabel, closedAction, type ActionKind, type ActionStatus, type ActionView } from "@/lib/expiry/actions";
import { printedDateStatus, type ExpiryItem, type ExpiryListing, type PrintedDateStatus } from "@/lib/expiry/presentation";
import { localReceivedAt } from "@/lib/inventory/deadlines";
import { inventoryHref, stockDate, stockQuantity } from "@/lib/inventory/listing";
import { Decimal } from "@/lib/inventory/quantities";
import { AllergenLine, AllergenWarning } from "@/components/allergens/allergen-line";
import { productAllergensHref } from "@/lib/allergens/allergens";
import styles from "./expiry.module.css";

type History = { revision: number; kind: ActionKind; status: ActionStatus; notes: string; quantity: string; recordedAt: string }[];
type Latest = { plan: ActionView | null; history: History };

const advice: Partial<Record<PrintedDateStatus["tone"], string>> = {
  expired: "Keep it apart from usable stock and follow your disposal procedure.",
  review: "Best-before is about quality. Have someone assess it before it’s used.",
  unknown: "Check the label before using this stock.",
};

export function ExpiryDetails({ item, status, listing, give }: { item: ExpiryItem; status: PrintedDateStatus; listing: ExpiryListing; give: string | null }) {
  const { timeZone } = listing;
  return <div className={outlook.details}>
    <div className={styles.who}><span className={outlook.art}><IngredientIllustration name={item.name} /></span><div><h3>{item.name}</h3><p>{[item.brand, item.supplier].filter(Boolean).join(" · ")}</p></div></div>
    <div className={styles.verdict} data-tone={status.tone}><strong>{status.label}</strong>{(status.tone === "unknown" && item.missingDateReason || advice[status.tone]) && <p>{status.tone === "unknown" && item.missingDateReason ? `${item.missingDateReason} ` : ""}{advice[status.tone]}</p>}</div>
    <dl className={styles.facts}>
      <div><dt>Printed date</dt><dd>{item.dateType === "NOT_APPLICABLE" ? "Not applicable" : stockDate(item.printedExpiryDate, timeZone)}<small>{item.dateType === "USE_BY" ? "Use-by, a safety date" : item.dateType === "BEST_BEFORE" ? "Best-before, a quality date" : item.dateType === "UNKNOWN" ? "Date type not checked" : "Confirmed when registered"}</small></dd></div>
      <div><dt>Recorded stock</dt><dd>{stockQuantity(item.remaining, item.unit)}<small>{[item.containers === null ? "Bulk stock" : `${item.containers} ${item.containers === 1 ? "container" : "containers"}`, item.estimated && "estimated"].filter(Boolean).join(", ")}</small></dd></div>
      {item.held !== "0" && <div><dt>Held</dt><dd>{stockQuantity(item.held, item.unit)}<small>Can’t be used</small></dd></div>}
      <div><dt>Storage</dt><dd>{item.storage.join(" · ")}</dd></div>
      <div><dt>Batch</dt><dd>{item.manufacturerBatchNumber ?? item.code}</dd></div>
      {item.allergens.label && <div className={styles.full}><dt>Allergens</dt><dd><AllergenLine label={item.allergens.label} /></dd></div>}
    </dl>
    <AllergenWarning allergens={item.allergens} advice="Read the pack label before using it. It can’t be offered to anyone until this is checked." href={listing.canManage ? productAllergensHref(item.productId) : null} />
    {item.hasOpenedContainers && <p className={styles.warn}>Some containers are open. Check their opening labels too.</p>}
    <Link className={styles.quiet} href={inventoryHref({ q: item.code, filter: "all", page: 1 })}>See it in Inventory</Link>
    <section className={styles.planning} aria-labelledby="expiry-plan-heading">
      <h4 id="expiry-plan-heading">{listing.canManage ? "Plan what to do" : "Action plan"}</h4>
      {listing.actionsAvailable ? <Plan item={item} listing={listing} give={give} /> : <p className={styles.warn} role="status">Action plans aren’t available here yet. Stock dates still work.</p>}
    </section>
  </div>;
}

function Plan({ item, listing, give }: { item: ExpiryItem; listing: ExpiryListing; give: string | null }) {
  const { timeZone, canManage } = listing;
  const router = useRouter();
  const [latest, setLatest] = useState<Latest | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const request = useRef<{ body: string; key: string } | null>(null);
  const busy = useRef(false);
  const url = `/api/expiry-actions/${item.id}`;
  useEffect(() => {
    const controller = new AbortController();
    inventoryRequest<Latest>(url, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setLatest(data); })
      .catch(cause => { if (!controller.signal.aborted) setError(messageFor(cause)); });
    return () => controller.abort();
  }, [url, attempt]);

  const plan = latest?.plan ?? null;
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const form = new FormData(event.currentTarget);
    setError(""); setMessage("");
    try {
      const status = String(form.get("status")) as ActionStatus;
      const closing = closedAction(status) && plan;
      const fields = { expectedLocationId: listing.locationId, expectedRevision: plan?.revision ?? 0,
        kind: closing ? plan.kind : String(form.get("kind")), status,
        quantity: closing ? plan.quantity : String(form.get("quantity")),
        dueAt: closing ? plan.dueAt : localReceivedAt(String(form.get("dueAt")), timeZone), notes: String(form.get("notes")),
      };
      const body = JSON.stringify(fields);
      if (request.current?.body !== body) request.current = { body, key: crypto.randomUUID() };
      busy.current = true; setPending(true);
      const result = await inventoryRequest<{ plan: ActionView }>(url, { method: "POST", body: JSON.stringify({ ...fields, requestKey: request.current.key }) });
      setLatest(current => ({ plan: result.plan, history: current?.history ?? [] })); setMessage("Plan saved."); router.refresh();
      const detail = await inventoryRequest<Latest>(url).catch(() => null);
      if (detail) setLatest(current => ({ plan: current?.plan ?? detail.plan, history: detail.history }));
    } catch (cause) { setError(messageFor(cause)); }
    finally { busy.current = false; setPending(false); }
  }

  // A forecast amount can only fill in a new plan; it never replaces a manager's own.
  const suggestion = give && (!plan || closedAction(plan.status)) && new Decimal(item.eligible).gt(0) ? Decimal.min(give, item.eligible).toFixed() : null;
  return <>
    {!latest ? error ? <button type="button" className={outlook.link} onClick={() => { setError(""); setAttempt(value => value + 1); }}>Try again</button> : <p role="status" className={styles.fine}>Loading the latest plan…</p> : <>
      {plan && <div className={styles.current} data-closed={closedAction(plan.status)}><ClipboardList size={16} aria-hidden="true" /><div><strong>{actionLabel(plan.kind)} · {actionStatusLabel(plan.status)}</strong><p>{stockQuantity(plan.quantity, item.unit)}, {closedAction(plan.status) ? `updated ${stockDate(plan.updatedAt, timeZone, true)}` : `due ${stockDate(plan.dueAt, timeZone, true)}`}</p>{!canManage && <p>{plan.notes}</p>}{plan.kind === "REDISTRIBUTE" && <Link href="/redistribution">Open redistribution</Link>}</div></div>}
      {canManage ? <ActionForm key={plan?.revision ?? 0} item={item} plan={plan} give={suggestion} timeZone={timeZone} pending={pending} onSubmit={save} />
        : !plan && <p className={styles.fine}>No plan has been recorded. A manager can add one.</p>}
    </>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    {message && <p className={styles.saved} role="status">{message}</p>}
    {latest && latest.history.length > 0 && <details className={styles.history}><summary>Past updates ({latest.history.length})</summary><ol>{latest.history.map(entry => <li key={entry.revision}><strong>{actionLabel(entry.kind)} · {actionStatusLabel(entry.status)}</strong><small>{stockQuantity(entry.quantity, item.unit)} · {stockDate(entry.recordedAt, timeZone, true)}</small><p>{entry.notes}</p></li>)}</ol></details>}
  </>;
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
  return <form onSubmit={onSubmit} className={styles.form}>
    <fieldset disabled={pending}>
      <label>Action<select name="kind" value={closing ? plan!.kind : kind} onChange={(event) => setKind(event.target.value as ActionKind)} disabled={closing}>{actionKinds.map((option) => <option key={option.value} value={option.value} disabled={!closing && !allowed.includes(option.value)}>{option.label}</option>)}</select></label>
      <label>Status<select name="status" value={status} onChange={(event) => setStatus(event.target.value as ActionStatus)}>{actionStatuses.filter((option) => plan && !closedAction(plan.status) || option.value === "PLANNED").map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      <label>Planned quantity ({item.unit.toLowerCase()})<input name="quantity" type="number" min={item.unit === "EACH" ? "1" : "0.000001"} step={item.unit === "EACH" ? "1" : "0.000001"} defaultValue={give ?? plan?.quantity ?? (kind === "REVIEW" || kind === "DISPOSE" ? item.remaining : item.eligible)} required disabled={closing} /></label>
      <label>Action deadline ({timeZone})<input name="dueAt" type="datetime-local" defaultValue={local(give ? suggested : plan?.dueAt ?? suggested)} required disabled={closing} /></label>
      <label className={styles.full}>Next steps / outcome<textarea name="notes" rows={3} minLength={3} maxLength={1000} defaultValue={plan && !closedAction(plan.status) ? plan.notes : give ? `Forecast says ${stockQuantity(give, item.unit)} is safe to give away.` : ""} required placeholder="Who will arrange this, where it should go, and what needs checking…" /></label>
    </fieldset>
    <p className={styles.fine}>Saving a plan doesn’t change stock amounts or dates, publish an offer or send a message. Giving food away still needs an agreed recipient, safety checks and a recorded handover.</p>
    {kind === "FREEZE" || kind === "PREPARE" ? <p className={styles.warn}>Follow your approved handling, cooling/freezing and labelling procedure. Saving this plan does not extend the food’s shelf life.</p> : null}
    <Button type="submit" className={styles.save} disabled={pending}>{pending ? "Saving…" : "Save plan"}</Button>
  </form>;
}
