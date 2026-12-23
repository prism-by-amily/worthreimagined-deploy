"use client";

import { useEffect, useRef, useState } from "react";
import { inventoryRequest as api, messageFor } from "@/components/inventory/client-api";
import { nextCountList, type CountPlan } from "@/lib/stock/count-plan";
import type { CheckSummary, CheckView, Options, Paged } from "@/lib/stock/views";
import { CountToday } from "./count-today";
import { IngredientPicker } from "./ingredient-picker";
import { StockFrame } from "./shared";
import { isIncrease } from "@/lib/stock/count-entry";
import { StockCheck, type CheckAction, type Reasons } from "./stock-check";
import { CheckFrequency, CheckHistory, OpenChecks, type HistoryStatus } from "./stock-check-list";
import { CountTodaySkeleton } from "./stock-skeletons";
import styles from "./stock.module.css";

type Lists = { plan: CountPlan; open: CheckSummary[]; history: Paged<CheckSummary> };
const saved: Record<CheckAction, string> = {
  SAVE: "Draft saved.",
  SUBMIT: "Counts submitted for manager approval.",
  APPROVE: "Approved. Stock balances and consumption estimates are updated.",
  CANCEL: "Stock check cancelled. Recorded stock was not changed.",
};

const fetchPlan = () => api<CountPlan>("/api/stock/count-plan");
async function fetchLists(page: number, status: HistoryStatus): Promise<Lists> {
  const list = (number: number, filter: string) => api<Paged<CheckSummary>>(`/api/stock/reconciliations?${new URLSearchParams({ page: String(number), ...(filter ? { status: filter } : {}) })}`);
  const [plan, history, submitted, drafts] = await Promise.all([fetchPlan(), list(page, status), list(1, "SUBMITTED"), list(1, "DRAFT")]);
  return { plan, history, open: [...submitted.items, ...drafts.items] };
}

export function ReconciliationWorkspace({ options: initial }: { options: Options }) {
  const [options, setOptions] = useState(initial);
  const [lists, setLists] = useState<Lists | null>(null);
  const [status, setStatus] = useState<HistoryStatus>("");
  const [check, setCheck] = useState<CheckView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  // Keep the key when a request fails, so retrying the same input is safe.
  const pending = useRef<{ body: string; key: string } | null>(null);

  useEffect(() => {
    let live = true;
    fetchLists(1, "").then(data => { if (live) setLists(data); }).catch(cause => { if (live) setError(messageFor(cause)); });
    return () => { live = false; };
  }, []);

  async function perform(run: () => Promise<void>) {
    setBusy(true); setError(""); setNotice("");
    try { await run(); } catch (cause) { setError(messageFor(cause)); } finally { setBusy(false); }
  }
  function requestKey(body: string) {
    if (pending.current?.body !== body) pending.current = { body, key: crypto.randomUUID() };
    return pending.current.key;
  }
  const load = async (id: string) => setCheck(await api<CheckView>(`/api/stock/reconciliations/${id}`));
  const showHistory = (page: number, next: HistoryStatus) => perform(async () => { setLists(await fetchLists(page, next)); setStatus(next); });

  async function start(ids: string[]) {
    const values = { expectedLocationId: options.locationId, productIds: [...ids].sort(), notes: "" };
    const key = requestKey(JSON.stringify(values));
    const result = await api<{ id: string }>("/api/stock/reconciliations", { method: "POST", body: JSON.stringify({ ...values, requestKey: key }) });
    pending.current = null;
    await load(result.id);
  }
  const create = (ids: string[]) => perform(() => start(ids));
  const startArea = (areaId: string | null) => perform(async () => {
    // Read the list again, so two people starting the same area get different food.
    const plan = await fetchPlan(), area = plan.areas.find(item => item.id === areaId);
    setLists(current => current && { ...current, plan });
    if (!area) { setNotice("Someone has already started the rest of this area."); return; }
    await start(nextCountList(area.items).map(item => item.productId));
  });
  const change = (action: CheckAction, counts: Record<string, string>, reasons: Reasons, notes: string) => perform(async () => {
    if (!check) return;
    const sendsCounts = action === "SAVE" || action === "SUBMIT";
    // Approval keeps the submitted counts and only adds reasons for higher ones.
    const explained = action === "APPROVE" ? check.items.filter(item => item.actualQuantity !== null && isIncrease(item.actualQuantity, item) && reasons[item.id]) : [];
    const values = { expectedLocationId: options.locationId, expectedRevision: check.revision, action, notes,
      items: sendsCounts ? check.items.map(item => ({ id: item.id, actualQuantity: counts[item.id]?.trim() || null, ...(isIncrease(counts[item.id], item) && reasons[item.id] ? { increaseReason: reasons[item.id] } : {}) }))
        : explained.map(item => ({ id: item.id, actualQuantity: item.actualQuantity, increaseReason: reasons[item.id] })) };
    const key = requestKey(JSON.stringify({ id: check.id, ...values }));
    await api(`/api/stock/reconciliations/${check.id}`, { method: "POST", body: JSON.stringify({ ...values, requestKey: key }) });
    pending.current = null;
    await load(check.id);
    setNotice(saved[action]);
  });
  const close = () => perform(async () => { setCheck(null); setLists(await fetchLists(1, status)); });
  const saveFrequency = (productId: string, frequencyHours: number | null) => perform(async () => {
    await api("/api/stock/policies", { method: "PUT", body: JSON.stringify({ expectedLocationId: options.locationId, productId, frequencyHours }) });
    const [next, plan] = await Promise.all([api<Options>(`/api/stock/options?${new URLSearchParams({ page: String(options.page) })}`), fetchPlan()]);
    setOptions(next); setLists(current => current && { ...current, plan });
    setNotice(frequencyHours === null ? "The app will choose how often to count it." : "Count frequency saved.");
  });

  const staff = options.access === "STAFF";
  return <StockFrame staff={staff} active="/stock-reconciliation" title={staff ? "Count stock" : "Stock checks"} description={staff ? "Count what is physically there. A manager checks and approves it." : "Count what is physically there, then a manager approves the correction."}>
    {check
      // A saved revision is the new starting point for unsaved-change tracking.
      ? <StockCheck key={check.id} check={check} options={options} busy={busy} error={error} notice={notice} onChange={change} onClose={() => void close()} />
      : <>
        {error && <p className={styles.error} role="alert">{error}</p>}
        {notice && <p role="status" className={styles.notice}>{notice}</p>}
        {!lists && !error && <CountTodaySkeleton />}
        {lists && <CountToday plan={lists.plan} timeZone={options.timeZone} canWrite={options.canWrite} busy={busy} onStart={areaId => void startArea(areaId)} />}
        <OpenChecks checks={lists?.open ?? []} options={options} busy={busy} onOpen={id => void perform(() => load(id))} />
        {options.canWrite && <IngredientPicker initial={options} busy={busy} onStart={ids => void create(ids)} />}
        <CheckHistory checks={lists?.history ?? null} status={status} timeZone={options.timeZone} busy={busy} failed={!!error}
          onOpen={id => void perform(() => load(id))} onShow={(page, next) => void showHistory(page, next)} />
        {options.canManage && <CheckFrequency initial={options.products} busy={busy} onSave={saveFrequency} />}
      </>}
  </StockFrame>;
}
