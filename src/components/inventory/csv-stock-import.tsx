"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, CloudUpload, Download, FileSpreadsheet, ThumbsDown, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CSV_MAX_BYTES, csvFields, csvValues, detectCsvMapping, readStockCsv, type CsvDefaults, type CsvField, type CsvImportRequest, type CsvMapping, type CsvPreview, type CsvTable } from "@/lib/inventory/csv-import";
import { localNow, localReceivedAt } from "@/lib/inventory/deadlines";
import { stockDate, stockMoney, stockQuantity } from "@/lib/inventory/listing";
import type { LocationOption, RegistrationResult, StorageOption, Unit } from "@/lib/inventory/types";
import { inventoryRequest, InventoryRequestError, messageFor } from "./client-api";
import { ExpectedChoice, useExpectedChoice } from "@/components/suppliers/expected-choice";
import { SupplierForm } from "@/components/suppliers/supplier-form";
import { supplierLabel, useSupplierOptions } from "@/components/suppliers/supplier-options";
import { similarKey, supplierPageHref } from "@/lib/suppliers/suppliers";
import { StorageSetup } from "./location-setup";
import { StockRegisteredToast } from "./stock-registered-toast";
import styles from "./stock-form.module.css";

const initialDefaults: CsvDefaults = { supplierId: "", expectedDeliveryId: "", receivedAt: "", storageLocationId: "", quarantineStorageLocationId: "", packagingCondition: "UNKNOWN", dateFormat: "ISO" };
type ImportResponse = { preview: CsvPreview } | { result: RegistrationResult };

export function CsvStockImport({ location, onDirtyChange, onBusyChange, onViewInventory }: {
  location: LocationOption; onDirtyChange: (dirty: boolean) => void; onBusyChange: (busy: boolean) => void; onViewInventory: () => void;
}) {
  const router = useRouter();
  const id = useId();
  const [csv, setCsv] = useState("");
  const [filename, setFilename] = useState("");
  const [table, setTable] = useState<CsvTable | null>(null);
  const [mapping, setMapping] = useState<CsvMapping>({});
  const [defaults, setDefaults] = useState<CsvDefaults>(initialDefaults);
  const [storage, setStorage] = useState<StorageOption[]>([]);
  const [storageError, setStorageError] = useState("");
  const [preview, setPreview] = useState<CsvPreview | null>(null);
  const [result, setResult] = useState<RegistrationResult | null>(null);
  const [checked, setChecked] = useState(false);
  const [status, setStatus] = useState<"idle" | "reading" | "previewing" | "importing" | "uncertain">("idle");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [fileKey, setFileKey] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const submitted = useRef<CsvImportRequest | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const locked = status !== "idle";
  const suppliers = useSupplierOptions(location.id);
  const [addingSupplier, setAddingSupplier] = useState(false);
  // The name in the file only suggests a supplier from the list. The choice stays visible and can be changed.
  const fileSupplier = useMemo(() => table?.rows.map((row) => csvValues(table, mapping, row).supplierName).find(Boolean) ?? "", [table, mapping]);
  const matches = fileSupplier ? (suppliers.items ?? []).filter(({ name }) => similarKey(name) === similarKey(fileSupplier)) : [];
  const suggested = matches.length === 1 ? matches[0].id : "";
  const supplierId = defaults.supplierId || suggested;
  const expected = useExpectedChoice(location, supplierId || null, defaults.receivedAt);

  useEffect(() => {
    const controller = new AbortController();
    inventoryRequest<{ items: StorageOption[] }>("/api/storage-locations", { signal: controller.signal })
      .then((data) => setStorage(data.items)).catch((cause) => { if (!controller.signal.aborted) setStorageError(messageFor(cause)); });
    return () => controller.abort();
  }, [location.id]);
  useEffect(() => { onBusyChange(locked); return () => onBusyChange(false); }, [locked, onBusyChange]);

  function changed() { setPreview(null); setError(""); setChecked(false); onDirtyChange(true); }
  function updateDefaults(changes: Partial<CsvDefaults>) { changed(); setDefaults((current) => ({ ...current, ...changes })); }
  /** Another file may come from another supplier, so an earlier choice never carries over. */
  function chooseSupplier(id: string) { updateDefaults({ supplierId: id }); expected.clear(); setAddingSupplier(false); }
  function showError(cause: unknown) {
    setError(messageFor(cause)); setFieldErrors(cause instanceof InventoryRequestError ? cause.fields : {});
    requestAnimationFrame(() => { errorRef.current?.scrollIntoView({ block: "center" }); errorRef.current?.focus({ preventScroll: true }); });
  }
  async function readFile(file?: File) {
    if (!file || locked) return;
    changed(); chooseSupplier(""); setStatus("reading"); setCsv(""); setTable(null); setMapping({}); setFilename(file.name);
    try {
      if (!/\.csv$/i.test(file.name)) throw new Error("Choose a .csv file from your supplier.");
      if (file.size > CSV_MAX_BYTES) throw new Error("Upload a CSV smaller than 100 KB.");
      const contents = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      const parsed = readStockCsv(contents);
      setCsv(contents); setTable(parsed); setMapping(detectCsvMapping(parsed.headers));
    } catch (cause) { showError(cause); }
    finally { setStatus("idle"); }
  }
  async function run(action: "preview" | "import") {
    if (status !== "idle" && status !== "uncertain") return;
    setError(""); setFieldErrors({});
    let request: CsvImportRequest;
    try {
      if (!supplierId) throw new Error("Choose the supplier who made this delivery.");
      request = status === "uncertain" && submitted.current ? submitted.current : {
        action, expectedLocationId: location.id, csv, mapping,
        defaults: { ...defaults, supplierId, expectedDeliveryId: expected.value, receivedAt: defaults.receivedAt ? localReceivedAt(defaults.receivedAt, location.timeZone) : "" },
        reviewToken: preview?.reviewToken, deliveryChecked: checked,
      };
      if (action === "import") submitted.current = request;
      setStatus(action === "preview" ? "previewing" : "importing");
      const data = await inventoryRequest<ImportResponse>("/api/stock-imports", { method: "POST", body: JSON.stringify(request) });
      if ("result" in data) { setResult(data.result); onDirtyChange(false); router.refresh(); }
      else { setPreview(data.preview); setChecked(false); }
      setStatus("idle");
    } catch (cause) {
      showError(cause);
      const uncertain = action === "import" && (!(cause instanceof InventoryRequestError) || cause.status >= 500);
      setStatus(uncertain ? "uncertain" : "idle");
      if (!uncertain && action === "import") { setPreview(null); setChecked(false); expected.reload(); }
    }
  }
  function reset() {
    setCsv(""); setFilename(""); setTable(null); setMapping({}); setPreview(null); setResult(null);
    chooseSupplier(""); expected.reload();
    setChecked(false); setStatus("idle"); setError(""); setFieldErrors({}); submitted.current = null;
    setFileKey((value) => value + 1); onDirtyChange(false);
  }

  const original = result?.original, chosen = suppliers.items?.find((supplier) => supplier.id === supplierId);
  if (result) return <div className={styles.body}>{!result.replayed && <StockRegisteredToast key={result.receiptId} />}
    <div className={styles.success} role="status"><h3>{result.replayed ? "This file was already imported" : "Stock imported"}</h3>
      <p>{original ? <>It was added on {stockDate(original.recordedAt, location.timeZone, true)} as a delivery from <strong>{original.supplier.name}</strong>. Nothing was added this time{chosen && chosen.id !== original.supplier.id ? `, so it won’t show under ${chosen.name}` : ""}.</>
        : result.replayed ? "The original delivery is available in Inventory. Nothing was added this time." : `${result.batchIds.length} batches from ${filename} are now in ${location.name}’s inventory.`}</p>
      {result.replayed && <p>Is this a new delivery? Its file needs its own invoice number or batch numbers.</p>}
      <p className={styles.hint}>Receipt {result.receiptId}</p>
    </div><div className={`${styles.actions} ${styles.tools}`}><Button asChild><Link href="/inventory" onClick={onViewInventory}>View inventory</Link></Button>{original && <Button asChild variant="outline"><Link href={supplierPageHref(original.supplier.id)} onClick={onViewInventory}>View {original.supplier.name}</Link></Button>}<Button type="button" variant="outline" onClick={reset}>Upload another CSV</Button></div>
  </div>;

  return <div className={styles.form} aria-busy={locked}>
    <div className={styles.body}>
      <fieldset className={styles.fieldset} disabled={locked}>
        <section className={styles.section} aria-labelledby={`${id}-upload`}>
          <div className={styles.importHeading}><FileSpreadsheet size={25} aria-hidden="true" /><div><h3 id={`${id}-upload`}>Upload your supplier’s CSV</h3><p className={styles.hint}>We’ll extract the stock details for you to review, then add the delivery to Inventory.</p></div></div>
          <label className={styles.uploadBox} data-dragging={dragging} data-selected={Boolean(table)} data-disabled={locked}
            onDragEnter={(event) => { event.preventDefault(); if (!locked && event.dataTransfer.types.includes("Files")) { dragDepth.current += 1; setDragging(true); } }}
            onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = locked ? "none" : "copy"; }}
            onDragLeave={(event) => { event.preventDefault(); dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDragging(false); }}
            onDrop={(event) => {
              event.preventDefault(); dragDepth.current = 0; setDragging(false);
              if (locked) return;
              if (event.dataTransfer.files.length > 1) { showError(new Error("Choose one CSV file per delivery.")); return; }
              void readFile(event.dataTransfer.files[0]);
            }}>
            <input key={fileKey} className={styles.uploadInput} type="file" accept=".csv,text/csv" aria-label="Supplier CSV file" aria-describedby={`${id}-file-help`} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void readFile(file); }} />
            <span className={styles.uploadIcon} aria-hidden="true">{table ? <FileSpreadsheet size={30} strokeWidth={1.5} /> : <CloudUpload size={32} strokeWidth={1.5} />}{table && <span className={styles.uploadCheck}><Check size={12} strokeWidth={3} /></span>}</span>
            <span className={styles.uploadCopy} role="status">
              <span className={styles.uploadTitle}>{status === "reading" ? "Reading your CSV…" : dragging ? "Drop your CSV here" : table ? filename : "Drag & drop your CSV here"}</span>
              <span className={styles.hint}>{table ? `${table.rows.length} stock ${table.rows.length === 1 ? "row" : "rows"} extracted · Ready to review` : "or choose a file from your device"}</span>
            </span>
            <span className={styles.uploadBrowse} aria-hidden="true">{table ? "Replace file" : "Browse files"}</span>
            <span id={`${id}-file-help`} className={styles.uploadLimits}>CSV · Up to 100 KB · 20 stock rows · UTF-8</span>
          </label>
          <div className={styles.uploadTemplate}><a href="/stock-import-template.csv" download><Download size={15} aria-hidden="true" />Download CSV template</a></div>
        </section>
        {table && <>
          <section className={styles.section} aria-labelledby={`${id}-supplier`}>
            <h3 id={`${id}-supplier`}>Who delivered this?</h3>
            <div className={styles.grid}>
              <div className={styles.field}><label htmlFor={`${id}-supplier-choice`}>Supplier</label><select id={`${id}-supplier-choice`} aria-describedby={`${id}-supplier-hint`} required value={supplierId} onChange={(event) => { chooseSupplier(event.target.value); }}>
                <option value="" disabled>{suppliers.items || suppliers.error ? "Choose a supplier" : "Loading suppliers…"}</option>{suppliers.items?.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplierLabel(supplier)}</option>)}</select>
                <span id={`${id}-supplier-hint`} className={styles.hint} role="status">{fileSupplier && suppliers.items && <>{!defaults.supplierId && suggested ? <>Matched to “{fileSupplier}” in the file. Change it if that’s wrong.</> : !supplierId ? <>The file says “{fileSupplier}”{matches.length ? ", and more than one supplier has that name." : ", which isn’t in your list."}</> : null}</>}</span></div>
              <ExpectedChoice choice={expected} supplierChosen={Boolean(supplierId)} onChange={changed} />
            </div>
            {suppliers.error && <div className={`${styles.error} ${styles.tools}`} role="alert"><p>Your suppliers couldn’t be loaded. {suppliers.error}</p><Button type="button" variant="outline" onClick={suppliers.reload}>Try again</Button></div>}
            {!location.canManage ? <p className={`${styles.hint} ${styles.tools}`}>Not in the list? Ask a manager to add them on the Suppliers page.</p>
              : addingSupplier ? <div className={styles.subsection}><h4>Add supplier</h4><SupplierForm name={supplierId ? "" : fileSupplier} submitLabel="Add supplier" confirmLabel="It’s a different supplier, add it" existing={{ has: (id) => Boolean(suppliers.items?.some((supplier) => supplier.id === id)), use: chooseSupplier }}
                request={(draft) => ({ path: "/api/suppliers", method: "POST", body: draft })} onSaved={(supplier) => { suppliers.add(supplier); chooseSupplier(supplier.id); }} onCancel={() => setAddingSupplier(false)} /></div>
                : <div className={styles.tools}><Button type="button" variant="outline" onClick={() => setAddingSupplier(true)}>Add a new supplier</Button></div>}
          </section>
          <section className={styles.section} aria-labelledby={`${id}-columns`}>
            <h3 id={`${id}-columns`}>{table.rows.length} stock {table.rows.length === 1 ? "row" : "rows"} extracted</h3>
            <p className={styles.hint}>Column matches are automatic. Check them if your supplier uses different headings. An unmapped field uses catalogue information or the delivery details below.</p>
            <details className={styles.mapping}><summary>Review column matches ({Object.values(mapping).filter(Boolean).length} matched)</summary><div className={`${styles.grid} ${styles.tools}`}>
              {(Object.keys(csvFields) as CsvField[]).map((field) => <label key={field} className={styles.field}>{csvFields[field][0]}
                <select value={mapping[field] ?? ""} onChange={(event) => { changed(); setMapping((current) => ({ ...current, [field]: event.target.value })); }}>
                  <option value="">Not in this CSV</option>{table.headers.map((header) => <option key={header} value={header}>{header}</option>)}
                </select></label>)}
            </div></details>
          </section>
          <section className={styles.section} aria-labelledby={`${id}-delivery`}>
            <h3 id={`${id}-delivery`}>Delivery details</h3><p className={styles.hint}>Used when the CSV doesn’t include these details. Storage assignment is optional. Any selected storage must belong to {location.name}.</p>
            <div className={`${styles.grid} ${styles.tools}`}>
              <label className={styles.field}>Received date and time ({location.timeZone})<input type="datetime-local" value={defaults.receivedAt} onChange={(event) => updateDefaults({ receivedAt: event.target.value })} /></label>
              <div className={styles.inline}><Button type="button" variant="outline" onClick={() => updateDefaults({ receivedAt: localNow(location.timeZone) })}>Use current time</Button></div>
              <label className={styles.field}>Accepted-stock storage (optional)<select value={defaults.storageLocationId} onChange={(event) => updateDefaults({ storageLocationId: event.target.value })}><option value="">Use CSV storage if provided; otherwise leave unassigned</option>{storage.filter((s) => !s.quarantine).map((s) => <option key={s.id} value={s.id}>{s.name} · {s.type.toLowerCase()}</option>)}</select></label>
              <label className={styles.field}>Quarantine storage (optional)<select value={defaults.quarantineStorageLocationId} onChange={(event) => updateDefaults({ quarantineStorageLocationId: event.target.value })}><option value="">Use CSV storage if provided; otherwise leave unassigned</option>{storage.filter((s) => s.quarantine).map((s) => <option key={s.id} value={s.id}>{s.name} · {s.type.toLowerCase()}</option>)}</select></label>
              <label className={styles.field}>Packaging condition<select value={defaults.packagingCondition} onChange={(event) => updateDefaults({ packagingCondition: event.target.value as CsvDefaults["packagingCondition"] })}><option value="UNKNOWN">Needs checking / use CSV</option><option value="INTACT">Intact</option><option value="DAMAGED">Damaged</option><option value="OPENED">Opened / seal broken</option></select></label>
              <label className={styles.field}>Date format<select value={defaults.dateFormat} onChange={(event) => updateDefaults({ dateFormat: event.target.value as CsvDefaults["dateFormat"] })}><option value="ISO">YYYY-MM-DD</option><option value="DMY">DD/MM/YYYY</option></select></label>
            </div>
            {storageError && <p className={`${styles.error} ${styles.tools}`} role="alert">{storageError}</p>}
            {location.canManage && <StorageSetup disabled={locked} onCreated={(item) => { changed(); setStorage((current) => [...current, item]); setStorageError(""); }} />}
          </section>
        </>}
      </fieldset>
      {preview && <section className={styles.section} aria-labelledby={`${id}-preview`} aria-live="polite">
        <h3 id={`${id}-preview`}>Import preview</h3>
        {preview.errors.length > 0 && <div className={styles.error} role="alert"><p>Fix these details, then preview again. No stock has been added.</p><ul>{preview.errors.map((issue) => <li key={`${issue.row}-${issue.message}`}>{issue.row ? `Row ${issue.row}: ` : ""}{issue.message}</li>)}</ul></div>}
        {preview.items.length > 0 && <div className={styles.importTable}><table><caption>{preview.items.length} valid stock rows in {filename}</caption><thead><tr><th>Product / batch</th><th>Received / decision</th><th>Printed date</th><th>Delivery cost</th></tr></thead><tbody>{preview.items.map((item) => <tr key={item.row}>
          <td><strong>{item.product}</strong><small>Row {item.row} · {item.batchNumber || "Batch number unavailable"}</small><small>{item.supplier} · {item.match}</small></td>
          <td>{stockQuantity(item.quantity, item.unit as Unit)}<small>{stockQuantity(item.accepted, item.unit as Unit)} accepted</small>{item.rejected !== "0" && <small>{stockQuantity(item.rejected, item.unit as Unit)} rejected</small>}{item.quarantined !== "0" && <small>{stockQuantity(item.quarantined, item.unit as Unit)} quarantined</small>}<small>{item.storage || (Number(item.accepted) > 0 || Number(item.quarantined) > 0 ? "Storage not assigned" : "No retained stock")}</small></td>
          <td>{stockDate(item.date, location.timeZone)}<small>{item.dateType.toLowerCase().replaceAll("_", " ")}</small></td><td>{stockMoney(item.totalCost, item.currency)}</td>
        </tr>)}</tbody></table></div>}
        {preview.warnings.length > 0 && <div className={`${styles.notice} ${styles.tools}`}><ul>{preview.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></div>}
        {preview.reviewToken && <label className={styles.importConfirm}><input type="checkbox" checked={checked} disabled={locked} onChange={(event) => setChecked(event.target.checked)} /><span>I have checked the quantities, dates, packaging and any required delivery temperatures against this delivery.</span></label>}
      </section>}
    </div>
    {table && <div className={styles.footer}>
      <p className={styles.hint}>{preview?.reviewToken ? `${preview.items.length} batches ready to import into ${location.name}.` : "Preview the extracted details before adding stock."}</p>
      {error && <div ref={errorRef} tabIndex={-1} className={styles.error} role="alert"><p>{error}</p>{Object.keys(fieldErrors).length > 0 && <ul>{Object.entries(fieldErrors).map(([field, message]) => <li key={field}>{field}: {message}</li>)}</ul>}{status === "uncertain" && <p>The result is not confirmed. Retry this same import to recover it without adding duplicate stock.</p>}</div>}
      <div className={`${styles.actions} ${styles.tools}`}>
        {status === "uncertain" ? <Button type="button" onClick={() => void run("import")}>Retry same import</Button>
          : preview?.reviewToken ? <Button type="button" disabled={locked || !checked} onClick={() => void run("import")}><Upload size={17} aria-hidden="true" />{status === "importing" ? "Importing stock…" : "Import stock"}</Button>
          : <Button type="button" disabled={locked} onClick={() => void run("preview")}>{status === "previewing" ? "Checking stock…" : "Preview stock"}</Button>}
      </div>
    </div>}
    {!table && error && <div ref={errorRef} tabIndex={-1} className={`${styles.error} ${styles.importFileError}`} role="alert">{error}</div>}
  </div>;
}
