"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { inventoryRequest, messageFor } from "@/components/inventory/client-api";
import type { Options, SurplusView } from "@/lib/stock/views";
import { SurplusBoard } from "./surplus-board";
import { SurplusFrame } from "./surplus-frame";
import { useStockRefresh } from "./use-stock-refresh";
import shared from "./stock.module.css";
import outlook from "./outlook.module.css";

export function SurplusWorkspace({ options }: { options: Options }) {
  const [view, setView] = useState<SurplusView | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const reload = useCallback(() => setRefresh(value => value + 1), []);
  useStockRefresh(reload);
  useEffect(() => {
    const controller = new AbortController();
    inventoryRequest<SurplusView>("/api/stock/surplus", { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) { setView(data); setError(""); } })
      .catch(cause => { if (!controller.signal.aborted) setError(messageFor(cause)); });
    return () => controller.abort();
  }, [refresh]);

  return <SurplusFrame>
    {error && <p role="alert" className={shared.error}>{error} <button type="button" className={outlook.link} onClick={reload}>Try again</button></p>}
    {!view ? !error && <p className={outlook.empty} role="status">Looking through your counts and use-by dates…</p>
      : !view.items.length && !view.checked ? <section className={outlook.panel}><div className={outlook.empty}><strong>No forecasts yet</strong><p>Count your ingredients on a few different days. The app learns how fast you use them, then shows what will be left over.</p><Link href="/stock-reconciliation">Start a stock check</Link></div></section>
      : <SurplusBoard view={view} categories={options.categories} timeZone={options.timeZone} access={{ locationId: options.locationId, canManage: options.canManage }} onSaved={reload} />}
    <p className={outlook.uncounted}>Want to see it with more data? <Link href="/surplus-intelligence/sample">Open the sample kitchen</Link></p>
  </SurplusFrame>;
}
