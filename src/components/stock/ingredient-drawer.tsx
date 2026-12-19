"use client";

import { useEffect, useState } from "react";
import { inventoryRequest, messageFor } from "@/components/inventory/client-api";
import { Dialog } from "@/components/ui/dialog";
import type { ConsumptionView } from "@/lib/stock/views";
import { IngredientConsumptionCard } from "./ingredient-consumption-card";
import shared from "./stock.module.css";
import styles from "./outlook.module.css";

export type Selected = { productId: string; unit: string; name: string };

export function IngredientDrawer({ selected, timeZone, refresh, onClose }: { selected: Selected | null; timeZone: string; refresh: number; onClose: () => void }) {
  // Keep the dialog mounted so the browser returns focus to the row on close.
  return <Dialog id="ingredient-outlook" title="Ingredient details" className={styles.drawer} open={selected !== null} onClose={onClose}>
    {selected && <Details key={`${selected.productId}/${selected.unit}`} selected={selected} timeZone={timeZone} refresh={refresh} />}
  </Dialog>;
}

function Details({ selected, timeZone, refresh }: { selected: Selected; timeZone: string; refresh: number }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ data: ConsumptionView; key: string } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const params = new URLSearchParams({ groupBy: "ingredient", productId: selected.productId });
  if (from) params.set("from", new Date(from).toISOString());
  if (to) params.set("to", new Date(to).toISOString());
  const key = params.toString();

  useEffect(() => {
    const controller = new AbortController();
    inventoryRequest<ConsumptionView>(`/api/stock/consumption?${key}`, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) { setResult({ data, key }); setError(null); } })
      .catch(cause => { if (!controller.signal.aborted) setError({ key, message: messageFor(cause) }); });
    return () => controller.abort();
  }, [key, refresh, retry]);

  const failed = error?.key === key;
  const ingredient = result?.data.ingredients?.find(item => item.unit === selected.unit);
  return <div className={styles.details}>
    {failed && <p role="alert" className={shared.error}>{error.message} <button type="button" className={styles.link} onClick={() => setRetry(value => value + 1)}>Try again</button></p>}
    <div aria-busy={result?.key !== key && !failed} className={styles.results}>
      {ingredient ? <IngredientConsumptionCard ingredient={ingredient} timeZone={timeZone} />
        : !failed && <p className={styles.empty}>{result ? "No checks in these dates." : `Loading ${selected.name}…`}</p>}
    </div>
    <details className={styles.dates} open={!!(from || to) || undefined}><summary>Show checks from certain dates</summary>
      <div className={shared.toolbar}>
        <label className={shared.field}>From<input type="datetime-local" value={from} max={to || undefined} onChange={event => setFrom(event.target.value)} /></label>
        <label className={shared.field}>To<input type="datetime-local" value={to} min={from || undefined} onChange={event => setTo(event.target.value)} /></label>
      </div>
      <p>Uses this device’s time. Predictions need the full history, so they pause while dates are set.</p>
      {(from || to) && <button type="button" className={styles.link} onClick={() => { setFrom(""); setTo(""); }}>Clear dates</button>}
    </details>
  </div>;
}
