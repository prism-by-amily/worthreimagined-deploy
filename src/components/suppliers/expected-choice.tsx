"use client";

import { useId, useState } from "react";
import styles from "@/components/inventory/stock-form.module.css";
import { localNow } from "@/lib/inventory/deadlines";
import { dueWords, suggestedExpected } from "@/lib/suppliers/expected";
import { useExpectedDeliveries } from "./supplier-options";

/**
 * Which expected delivery is being registered. The one due that day is picked
 * for you when there is only one; the choice stays visible and can be changed.
 */
export function useExpectedChoice(location: { id: string; timeZone: string }, supplierId: string | null, receivedAt: string) {
  const { items, error, reload } = useExpectedDeliveries(location.id);
  const [picked, setPicked] = useState<{ supplierId: string; id: string } | null>(null);
  const open = supplierId ? (items ?? []).filter((delivery) => delivery.supplierId === supplierId) : [];
  const receivedOn = (receivedAt || localNow(location.timeZone)).slice(0, 10);
  const chosen = picked && picked.supplierId === supplierId ? picked.id : suggestedExpected(open, receivedOn, location.timeZone)?.id;
  return { open, error, reload, timeZone: location.timeZone, value: open.some(({ id }) => id === chosen) ? chosen! : "", choose: (id: string) => { if (supplierId) setPicked({ supplierId, id }); }, clear: () => setPicked(null) };
}

export function ExpectedChoice({ choice, supplierChosen, onChange }: { choice: ReturnType<typeof useExpectedChoice>; supplierChosen: boolean; onChange: () => void }) {
  const id = useId();
  if (!supplierChosen) return null;
  if (choice.error) return <p className={styles.hint} role="status">Expected deliveries couldn’t be loaded. You can still add this one, and a manager can mark it as arrived.</p>;
  if (!choice.open.length) return null;
  const now = new Date().toISOString();
  return <div className={styles.field}><label htmlFor={id}>Which expected delivery is this?</label><select id={id} aria-describedby={`${id}-hint`} value={choice.value} onChange={(event) => { choice.choose(event.target.value); onChange(); }}>
    <option value="">Not one of these</option>{choice.open.map((delivery) => <option key={delivery.id} value={delivery.id}>{dueWords(delivery.expectedAt, choice.timeZone, now).text}</option>)}</select>
    <span id={`${id}-hint`} className={styles.hint}>Saving marks it as arrived.</span></div>;
}
