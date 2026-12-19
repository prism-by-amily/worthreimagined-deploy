"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Temporal } from "@js-temporal/polyfill";
import { inventoryRequest, messageFor } from "@/components/inventory/client-api";
import { Button } from "@/components/ui/button";
import { localReceivedAt } from "@/lib/inventory/deadlines";
import { Decimal } from "@/lib/inventory/quantities";
import { spare, type BusyLevel, type SurplusBatch, type SurplusItem } from "@/lib/stock/surplus-list";
import { outlookAmount } from "./consumption-format";
import { busyText } from "./surplus-text";
import styles from "./surplus.module.css";

const HOUR = 3_600_000;

/** Choose how much to give and save it as a plan. The server repeats every check, and stock doesn't change. */
export function GiveForm({ item, batch, level, asOf, timeZone, locationId, onSaved }: {
  item: SurplusItem; batch: SurplusBatch; level: BusyLevel; asOf: string; timeZone: string; locationId: string | null; onSaved: () => void;
}) {
  const id = useId(), max = new Decimal(spare(batch, level)), step = item.unit === "EACH" ? 1 : 10;
  const [chosen, setChosen] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const request = useRef<{ body: string; key: string } | null>(null);
  // A busier setting can lower the limit below an amount already chosen.
  const value = Decimal.min(chosen ?? max, max), label = outlookAmount(value.toFixed(), item.unit);
  const choose = (next: InstanceType<typeof Decimal>) => { setChosen(Decimal.max(step, Decimal.min(next, max)).toFixed()); setDone(false); };
  const local = (time: number) => Temporal.Instant.fromEpochMilliseconds(Math.round(time)).toZonedDateTimeISO(timeZone).toPlainDateTime().toString({ smallestUnit: "minute" });
  const now = Date.parse(asOf), deadline = Date.parse(batch.at);
  // Midday on the last day leaves time to collect; with less than a day left, halfway there.
  const suggested = local(deadline - 12 * HOUR > now + 2 * HOUR ? deadline - 12 * HOUR : now + (deadline - now) / 2);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    if (!locationId || !batch.id) { setDone(true); return; }
    try {
      const dueAt = localReceivedAt(String(new FormData(event.currentTarget).get("dueAt")), timeZone);
      const body = { expectedLocationId: locationId, expectedRevision: batch.plan?.revision ?? 0, kind: "REDISTRIBUTE", status: "PLANNED", quantity: value.toFixed(), dueAt,
        notes: `Surplus forecast: up to ${outlookAmount(max.toFixed(), item.unit)} is spare (${busyText(level).toLowerCase()}). Check the food before it leaves.` };
      const text = JSON.stringify(body);
      if (request.current?.body !== text) request.current = { body: text, key: crypto.randomUUID() };
      setPending(true);
      await inventoryRequest(`/api/expiry-actions/${batch.id}`, { method: "POST", body: JSON.stringify({ ...body, requestKey: request.current.key }) });
      onSaved();
    } catch (cause) { setError(messageFor(cause)); }
    finally { setPending(false); }
  }

  return <form className={styles.give} onSubmit={save}>
    <div className={styles.giveHead}><label htmlFor={`${id}-amount`}>How much will you give?</label><output htmlFor={`${id}-amount`}>{label}</output></div>
    <div className={styles.slider}>
      <button type="button" aria-label="Give less" disabled={value.lte(step)} onClick={() => choose(value.minus(item.unit === "EACH" ? 1 : 100))}>−</button>
      <input id={`${id}-amount`} type="range" min={step} max={max.toNumber()} step={step} value={value.toNumber()} aria-valuetext={label} onChange={event => choose(new Decimal(event.target.value))} />
      <button type="button" aria-label="Give more" disabled={value.gte(max)} onClick={() => choose(value.plus(item.unit === "EACH" ? 1 : 100))}>+</button>
    </div>
    <label className={styles.due}>Collected by<input type="datetime-local" name="dueAt" required defaultValue={suggested} min={local(now)} max={local(deadline - 60_000)} /></label>
    <Button type="submit" disabled={pending}>{pending ? "Saving…" : `Plan to give away ${label}`}</Button>
    <p className={styles.fine}>“Safe” means your kitchen shouldn’t need it. Check the food, its storage and allergens before it leaves. Stock doesn’t change until a handover is recorded.</p>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {done && <p role="status" className={styles.saved}>This is sample data, so nothing was saved. In your own kitchen, {label} would now be planned and ready to offer.</p>}
  </form>;
}
