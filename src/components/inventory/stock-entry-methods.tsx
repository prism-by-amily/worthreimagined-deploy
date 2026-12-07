"use client";

import { useCallback, useRef, useState } from "react";
import { FileSpreadsheet, PenLine } from "lucide-react";
import type { LocationOption } from "@/lib/inventory/types";
import { StockRegistrationForm } from "./stock-registration-form";
import { CsvStockImport } from "./csv-stock-import";
import styles from "./stock-form.module.css";

export function StockEntryMethods({ location, onDirtyChange, onBusyChange, onViewInventory }: {
  location: LocationOption; onDirtyChange: (dirty: boolean) => void; onBusyChange: (busy: boolean) => void; onViewInventory: () => void;
}) {
  const [method, setMethod] = useState<"csv" | "manual">("csv");
  const [manualVisited, setManualVisited] = useState(false);
  const [busy, setBusy] = useState(false);
  const dirty = useRef({ csv: false, manual: false });
  const csvDirty = useCallback((value: boolean) => { dirty.current.csv = value; onDirtyChange(value || dirty.current.manual); }, [onDirtyChange]);
  const manualDirty = useCallback((value: boolean) => { dirty.current.manual = value; onDirtyChange(value || dirty.current.csv); }, [onDirtyChange]);
  const reportBusy = useCallback((value: boolean) => { setBusy(value); onBusyChange(value); }, [onBusyChange]);
  return <>
    <div className={styles.entryMethods} role="group" aria-label="How to add stock">
      <button type="button" disabled={busy} aria-pressed={method === "csv"} onClick={() => setMethod("csv")}><FileSpreadsheet size={18} aria-hidden="true" /><span>Upload CSV<small>Automatic entry</small></span></button>
      <button type="button" disabled={busy} aria-pressed={method === "manual"} onClick={() => { setManualVisited(true); setMethod("manual"); }}><PenLine size={18} aria-hidden="true" /><span>Enter manually<small>Optional</small></span></button>
    </div>
    <div hidden={method !== "csv"}><CsvStockImport location={location} onDirtyChange={csvDirty} onBusyChange={reportBusy} onViewInventory={onViewInventory} /></div>
    <div hidden={method !== "manual"}>{manualVisited && <StockRegistrationForm location={location} onDirtyChange={manualDirty} onBusyChange={reportBusy} onViewInventory={onViewInventory} />}</div>
  </>;
}
