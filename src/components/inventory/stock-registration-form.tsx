"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PrismLoader } from "@/components/prism-loader";
import { localNow, localReceivedAt } from "@/lib/inventory/deadlines";
import { InventoryError } from "@/lib/inventory/errors";
import { parseRegistration } from "@/lib/inventory/validation";
import type { BatchInput, DeliveryAllergens, LocationOption, ProductDraft, ProductOption, ReferenceOrDraft, RegistrationInput, RegistrationResult, StorageOption, SupplierDraft } from "@/lib/inventory/types";
import { ProductPicker } from "./product-picker";
import { SupplierPicker } from "./supplier-picker";
import { StockSummary } from "./stock-summary";
import { StockRegisteredToast } from "./stock-registered-toast";
import { validateStockFields } from "./client-validation";
import { StorageSetup } from "./location-setup";
import { inventoryRequest, InventoryRequestError, messageFor } from "./client-api";
import { ExpectedChoice, useExpectedChoice } from "@/components/suppliers/expected-choice";
import { AllergenLine } from "@/components/allergens/allergen-line";
import styles from "./stock-form.module.css";

type BatchDraft = {
  key: string; trackingMode: BatchInput["trackingMode"]; unit: BatchInput["unit"]; quantityPerContainer: string;
  manufacturerBatchNumber: string; missingBatchReason: string; quality: BatchInput["quantityQuality"];
  received: string; accepted: string; rejected: string; quarantined: string; decision: "ACCEPTED" | "REJECTED" | "QUARANTINED" | "PARTIAL";
  dateType: BatchInput["dateType"]; expiryDate: string; missingDateReason: string; storageId: string; quarantineStorageId: string;
  packaging: BatchInput["packagingCondition"]; temperature: string; reason: string; review: string; sameLabel: boolean;
  costKnown: boolean; costBasis: "PER_CONTAINER" | "PER_UNIT" | "TOTAL_BATCH"; price: string;
};

function newBatch(key: string, defaults?: ProductDraft | null): BatchDraft {
  return { key, trackingMode: defaults?.trackingMode ?? "PACKAGED", unit: defaults?.unit ?? "EACH", quantityPerContainer: defaults?.quantityPerContainer ?? "", manufacturerBatchNumber: "", missingBatchReason: "", quality: "VERIFIED", received: "", accepted: "", rejected: "0", quarantined: "0", decision: "ACCEPTED", dateType: "UNKNOWN", expiryDate: "", missingDateReason: "", storageId: "", quarantineStorageId: "", packaging: "UNKNOWN", temperature: "", reason: "", review: "", sameLabel: false, costKnown: false, costBasis: defaults?.trackingMode === "BULK" ? "PER_UNIT" : "PER_CONTAINER", price: "" };
}

function toBatch(row: BatchDraft, product: ReferenceOrDraft<ProductDraft> | null, allergens: DeliveryAllergens | null): BatchInput {
  const packaged = row.trackingMode === "PACKAGED";
  return { product: product ?? { id: "" }, trackingMode: row.trackingMode, unit: row.unit, quantityPerContainer: packaged ? row.quantityPerContainer : null,
    manufacturerBatchNumber: row.manufacturerBatchNumber || null, missingBatchReason: row.missingBatchReason || null, quantityQuality: row.quality,
    receivedContainerCount: packaged ? Number(row.received) : null, acceptedContainerCount: packaged ? Number(row.accepted) : null, rejectedContainerCount: packaged ? Number(row.rejected) : null, quarantinedContainerCount: packaged ? Number(row.quarantined) : null,
    receivedQuantity: packaged ? null : row.received, acceptedQuantity: packaged ? null : row.accepted, rejectedQuantity: packaged ? null : row.rejected, quarantinedQuantity: packaged ? null : row.quarantined,
    dateType: row.dateType, printedExpiryDate: row.expiryDate || null, missingDateReason: row.missingDateReason || null,
    storageLocationId: row.storageId || null, quarantineStorageLocationId: row.quarantineStorageId || null, packagingCondition: row.packaging,
    deliveryTemperature: row.temperature || null, dispositionReason: row.reason || null, qualityReviewNote: row.review || null,
    allergenCheckId: row.sameLabel && allergens?.status === "VERIFIED" ? allergens.checkId : null,
    cost: row.costKnown ? { basis: row.costBasis, amount: row.price, currency: "GBP" } : null,
  };
}

function Field({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={`${styles.field}${wide ? ` ${styles.wide}` : ""}`}>{label}{children}</label>;
}

/** The label of every delivery is compared with what is recorded, because recipes change. Leaving it blank is always allowed. */
function LabelCheck({ allergens, checked, onChange }: { allergens: DeliveryAllergens | null; checked: boolean; onChange: (checked: boolean) => void }) {
  if (allergens?.status !== "VERIFIED") return <p className={`${styles.notice} ${styles.wide}`}>{allergens ? <><strong>Allergens are on hold:</strong> {allergens.reason}<br />You can still register this delivery. Tell a manager if you have the new label.</> : "Nobody has checked this product’s allergens yet. You can still register it, and a manager can check the label afterwards."}</p>;
  return <div className={`${styles.notice} ${styles.wide}`}><p>Recorded allergens: <AllergenLine label={allergens.label} /></p>
    <div className={styles.inline}><label><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />I read this batch’s label and it says the same</label></div>
    <p className={styles.hint}>Leave it blank if the label is different or you haven’t read it. A manager can check it later.</p></div>;
}

export function StockRegistrationForm({ location, onDirtyChange, onBusyChange, onViewInventory }: { location: LocationOption; onDirtyChange: (dirty: boolean) => void; onBusyChange: (busy: boolean) => void; onViewInventory?: () => void }) {
  const router = useRouter();
  const errorId = useId();
  const [product, setProduct] = useState<ReferenceOrDraft<ProductDraft> | null>(null);
  const [allergens, setAllergens] = useState<DeliveryAllergens | null>(null);
  const [supplier, setSupplier] = useState<ReferenceOrDraft<SupplierDraft> | null>(null);
  const [rows, setRows] = useState<BatchDraft[]>(() => [newBatch("batch-0")]);
  const [receivedAt, setReceivedAt] = useState("");
  const [invoice, setInvoice] = useState("");
  const [notes, setNotes] = useState("");
  const [storage, setStorage] = useState<StorageOption[]>([]);
  const [storageError, setStorageError] = useState("");
  const [status, setStatus] = useState<"idle" | "pending" | "uncertain" | "success">("idle");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [validationAttempted, setValidationAttempted] = useState(false);
  const [temperatureRequired, setTemperatureRequired] = useState(false);
  const [result, setResult] = useState<RegistrationResult | null>(null);
  const defaults = useRef<ProductDraft | null>(null);
  const nextRow = useRef(1);
  const key = useRef<string | null>(null);
  const submittedPayload = useRef<RegistrationInput | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const locked = status === "pending" || status === "uncertain";
  const expected = useExpectedChoice(location, supplier && "id" in supplier ? supplier.id : null, receivedAt);

  useEffect(() => {
    const controller = new AbortController();
    inventoryRequest<{ items: StorageOption[] }>("/api/storage-locations", { signal: controller.signal }).then((data) => setStorage(data.items)).catch((cause) => { if (!controller.signal.aborted) setStorageError(messageFor(cause)); });
    return () => controller.abort();
  }, [location.id]);
  useEffect(() => { onBusyChange(locked); return () => onBusyChange(false); }, [locked, onBusyChange]);

  function showError(message: string, fields: Record<string, string> = {}, invalidField?: HTMLElement) {
    setError(message); setFieldErrors(fields);
    requestAnimationFrame(() => {
      const target = invalidField ?? errorRef.current;
      target?.scrollIntoView({ block: "center" });
      target?.focus({ preventScroll: true });
    });
  }

  function dirty() { onDirtyChange(true); }
  function update(key: string, changes: Partial<BatchDraft>) { dirty(); setRows((current) => current.map((row) => row.key === key ? { ...row, ...changes } : row)); }
  function updateReceived(row: BatchDraft, value: string) {
    update(row.key, { received: value, ...(row.decision === "ACCEPTED" ? { accepted: value, rejected: "0", quarantined: "0" } : row.decision === "REJECTED" ? { accepted: "0", rejected: value, quarantined: "0" } : row.decision === "QUARANTINED" ? { accepted: "0", rejected: "0", quarantined: value } : {}) });
  }
  function updateDecision(row: BatchDraft, decision: BatchDraft["decision"]) {
    update(row.key, { decision, ...(decision === "ACCEPTED" ? { accepted: row.received, rejected: "0", quarantined: "0" } : decision === "REJECTED" ? { accepted: "0", rejected: row.received, quarantined: "0" } : decision === "QUARANTINED" ? { accepted: "0", rejected: "0", quarantined: row.received } : {}) });
  }
  // A tick means "the same as these allergens", so another product starts without one.
  function chooseAllergens(value: DeliveryAllergens | null) {
    setAllergens(value);
    setRows((current) => current.some((row) => row.sameLabel) ? current.map((row) => ({ ...row, sameLabel: false })) : current);
  }
  function applyProductDefaults(value: ProductDraft & Pick<ProductOption, "allergenCheck">) {
    chooseAllergens(value.allergenCheck ?? null);
    setTemperatureRequired(value.temperatureCheckRequired || value.storageType !== "AMBIENT");
    const previous = defaults.current;
    defaults.current = value;
    if (!previous || previous.unit !== value.unit || previous.trackingMode !== value.trackingMode || previous.quantityPerContainer !== value.quantityPerContainer) {
      setRows((current) => current.map((row) => ({ ...row, trackingMode: value.trackingMode, unit: value.unit, quantityPerContainer: value.quantityPerContainer ?? "", costBasis: value.trackingMode === "BULK" && row.costBasis === "PER_CONTAINER" ? "PER_UNIT" : row.costBasis })));
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "pending" || status === "success") return;
    setError(""); setFieldErrors({});
    let payload: RegistrationInput;
    try {
      if (status === "uncertain" && submittedPayload.current) payload = submittedPayload.current;
      else {
        // Handle native constraints here so offscreen invalid fields cannot
        // silently prevent the submit handler from running.
        setValidationAttempted(true);
        const form = event.currentTarget;
        const invalidFields = validateStockFields(form, errorId);
        const missingSelections: Record<string, string> = {};
        const focusTargets: HTMLElement[] = invalidFields.map(({ field }) => field);
        if (!product) {
          missingSelections.product = "Select a product from the catalogue or register a new product.";
          const input = form.querySelector<HTMLElement>("[data-stock-product] input");
          if (input) focusTargets.push(input);
        }
        if (!supplier) {
          missingSelections.supplier = "Select a supplier or enter a new supplier’s details.";
          const input = form.querySelector<HTMLElement>("[data-stock-supplier] input");
          if (input) focusTargets.push(input);
        }
        const errors = { ...missingSelections, ...Object.fromEntries(invalidFields.map(({ message }, index) => [`field-${index}`, message])) };
        if (Object.keys(errors).length) {
          focusTargets.sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
          showError("Complete the highlighted fields before registering stock.", errors, focusTargets[0]);
          return;
        }
        if (!product || !supplier) throw new Error("Select or register both a product and a supplier.");
        if (rows.some((row) => !row.received.trim() || !row.accepted.trim())) throw new Error("Complete the received and accepted quantity for every batch.");
        payload = parseRegistration({ expectedLocationId: location.id, supplier, receivedAt: localReceivedAt(receivedAt, location.timeZone), invoiceReference: invoice || null, notes: notes || null, batches: rows.map((row) => toBatch(row, product, allergens)), expectedDeliveryId: expected.value || null });
      }
      if (!key.current) key.current = crypto.randomUUID();
    } catch (cause) { showError(messageFor(cause), cause instanceof InventoryError ? cause.fields : {}); return; }
    submittedPayload.current = payload;
    setStatus("pending");
    try {
      const registered = await inventoryRequest<RegistrationResult>("/api/stock-registrations", { method: "POST", headers: { "Idempotency-Key": key.current }, body: JSON.stringify(payload) });
      setResult(registered); setStatus("success"); onDirtyChange(false); router.refresh();
    } catch (cause) {
      showError(messageFor(cause));
      if (cause instanceof InventoryRequestError && cause.status < 500) { setFieldErrors(cause.fields); setStatus("idle"); submittedPayload.current = null; expected.reload(); }
      else setStatus("uncertain");
    }
  }

  function reset() {
    setProduct(null); setSupplier(null); expected.clear(); expected.reload(); setRows([newBatch("batch-0")]); defaults.current = null; nextRow.current = 1;
    setReceivedAt(""); setInvoice(""); setNotes(""); setResult(null); setError(""); setStatus("idle"); setFieldErrors({}); setValidationAttempted(false); setTemperatureRequired(false); key.current = null; submittedPayload.current = null; onDirtyChange(false);
  }

  if (result) return <div className={styles.body}><StockRegisteredToast key={result.receiptId} /><div className={styles.success}><h3>Stock registered</h3><p>{result.replayed ? "The original registration was confirmed. No duplicate stock was created." : "The delivery has been saved."}</p><p>{result.containerCount} independently tracked container(s).</p><ul>{result.batchCodes.map((code) => <li key={code}>{code}</li>)}</ul><p className={styles.hint}>Receipt {result.receiptId}</p></div><div className={`${styles.actions} ${styles.tools}`}><Button asChild><Link href="/inventory" onClick={onViewInventory}>View inventory</Link></Button><Button type="button" variant="outline" onClick={reset}>Register another delivery</Button></div></div>;

  const preview = rows.map((row) => toBatch(row, product, allergens));
  const quantityInput = (row: BatchDraft, property: "received" | "accepted" | "rejected" | "quarantined", label: string) => <Field label={label}><input type="number" min={property === "received" ? row.trackingMode === "PACKAGED" ? "1" : "0.000001" : "0"} step={row.trackingMode === "PACKAGED" ? "1" : "0.000001"} required value={row[property]} onChange={(event) => property === "received" ? updateReceived(row, event.target.value) : update(row.key, { [property]: event.target.value })} /></Field>;

  return <form className={styles.form} noValidate onSubmit={submit} data-validation-attempted={validationAttempted} aria-busy={status === "pending"} onChange={(event) => {
    if (!validationAttempted) return;
    const form = event.currentTarget;
    // React first updates conditional required attributes, then we clear any
    // corrected fields' accessibility errors without moving the user's focus.
    requestAnimationFrame(() => validateStockFields(form, errorId));
  }}>
    <div className={styles.body}>
      <fieldset className={styles.fieldset} disabled={locked}>
        <section className={styles.section} aria-labelledby="stock-product-heading"><h3 id="stock-product-heading">Product details</h3><ProductPicker value={product} onChange={(value) => { setProduct(value); chooseAllergens(null); dirty(); }} onDefaults={applyProductDefaults} canManage={location.canManage} disabled={locked} acceptingStock={rows.some((row) => Number(row.accepted) > 0)} selectionError={validationAttempted && !product ? "Select a product or register a new product." : undefined} /></section>
        <section className={styles.section} aria-labelledby="stock-batches-heading"><h3 id="stock-batches-heading">Batch information and dates</h3><p className={styles.hint}>Use separate batches for different manufacturer lot numbers or printed dates.</p>
          {rows.map((row, index) => <div className={styles.batch} key={row.key} data-batch-label={`Batch ${index + 1}`}><div className={styles.rowHeading}><h4>Batch {index + 1}</h4>{rows.length > 1 && <Button type="button" variant="outline" onClick={() => { dirty(); setRows((current) => current.filter((item) => item.key !== row.key)); }}>Remove batch {index + 1}</Button>}</div>
            <div className={styles.grid}>
              <Field label="Manufacturer batch number"><input maxLength={150} value={row.manufacturerBatchNumber} onChange={(event) => update(row.key, { manufacturerBatchNumber: event.target.value })} /></Field>
              <Field label="If unavailable, explain why"><input required={!row.manufacturerBatchNumber.trim()} maxLength={500} value={row.missingBatchReason} onChange={(event) => update(row.key, { missingBatchReason: event.target.value })} /></Field>
              <Field label="Tracking mode"><select value={row.trackingMode} onChange={(event) => update(row.key, { trackingMode: event.target.value as BatchDraft["trackingMode"], costBasis: event.target.value === "BULK" ? "PER_UNIT" : "PER_CONTAINER" })}><option value="PACKAGED">Individual containers</option><option value="BULK">Bulk or loose stock</option></select></Field>
              <Field label="Measurement unit"><select value={row.unit} onChange={(event) => update(row.key, { unit: event.target.value as BatchDraft["unit"] })}><option value="EACH">Pieces</option><option value="G">Grams</option><option value="KG">Kilograms</option><option value="ML">Millilitres</option><option value="L">Litres</option></select></Field>
              {row.trackingMode === "PACKAGED" && <Field label="Quantity per container"><input type="number" min="0.000001" step="0.000001" required value={row.quantityPerContainer} onChange={(event) => update(row.key, { quantityPerContainer: event.target.value })} /></Field>}
              <Field label="Quantity quality"><select value={row.quality} onChange={(event) => update(row.key, { quality: event.target.value as BatchDraft["quality"] })}><option value="VERIFIED">Verified quantity</option><option value="ESTIMATED">Estimated quantity</option></select></Field>
              <Field label="Delivery acceptance"><select value={row.decision} onChange={(event) => updateDecision(row, event.target.value as BatchDraft["decision"])}><option value="ACCEPTED">All accepted</option><option value="REJECTED">All rejected</option><option value="QUARANTINED">All quarantined</option><option value="PARTIAL">Partial acceptance</option></select></Field>
              {quantityInput(row, "received", row.trackingMode === "PACKAGED" ? "Containers received" : "Quantity received")}
              {row.decision === "PARTIAL" && <>{quantityInput(row, "accepted", "Accepted quantity")}{quantityInput(row, "rejected", "Rejected quantity")}{quantityInput(row, "quarantined", "Quarantined quantity")}</>}
              <Field label="Printed date type"><select required={Number(row.accepted) > 0} value={row.dateType === "UNKNOWN" ? "" : row.dateType} onChange={(event) => update(row.key, { dateType: event.target.value as BatchDraft["dateType"] || "UNKNOWN", expiryDate: !event.target.value || event.target.value === "NOT_APPLICABLE" ? "" : row.expiryDate })}><option value="">Missing / needs verification</option><option value="USE_BY">Use by</option><option value="BEST_BEFORE">Best before</option><option value="NOT_APPLICABLE">Not applicable</option></select></Field>
              {(row.dateType === "USE_BY" || row.dateType === "BEST_BEFORE") && <Field label="Original printed expiry date"><input type="date" required={Number(row.accepted) > 0} value={row.expiryDate} onChange={(event) => update(row.key, { expiryDate: event.target.value })} /></Field>}
              {(!row.expiryDate || row.dateType === "UNKNOWN" || row.dateType === "NOT_APPLICABLE") && <Field label="Date explanation" wide><input required maxLength={500} value={row.missingDateReason} onChange={(event) => update(row.key, { missingDateReason: event.target.value })} /><span className={styles.hint}>Do not infer missing dates. Unresolved safety dates require rejection or quarantine.</span></Field>}
            </div>
          </div>)}
          <Button type="button" variant="outline" disabled={rows.length >= 20} onClick={() => { dirty(); const id = `batch-${nextRow.current++}`; setRows((current) => [...current, newBatch(id, defaults.current)]); }}>Add another batch</Button>
        </section>
        <section className={styles.section} aria-labelledby="stock-storage-heading"><h3 id="stock-storage-heading">Storage and delivery checks</h3><div className={styles.grid}>
          <Field label={`Received date and time (${location.timeZone})`}><input type="datetime-local" required value={receivedAt} onChange={(event) => { setReceivedAt(event.target.value); dirty(); }} /><span className={styles.hint}>Times are interpreted in the restaurant timezone.</span></Field>
          <div className={styles.inline}><Button type="button" variant="outline" onClick={() => { setReceivedAt(localNow(location.timeZone)); dirty(); }}>Use current time</Button></div>
          <SupplierPicker value={supplier} onChange={(value) => { setSupplier(value); dirty(); }} disabled={locked} selectionError={validationAttempted && !supplier ? "Select a supplier or enter a new supplier’s details." : undefined} />
          <ExpectedChoice choice={expected} supplierChosen={Boolean(supplier && "id" in supplier)} onChange={dirty} />
        </div>
          {storageError && <p className={styles.error} role="alert">{storageError}</p>}
          {!storage.length && <p className={`${styles.notice} ${styles.tools}`}>Storage is optional. You can register stock without assigning a storage location.</p>}
          {location.canManage && <StorageSetup disabled={locked} onCreated={(item) => { setStorage((current) => [...current, item].sort((a, b) => a.name.localeCompare(b.name))); setStorageError(""); }} />}
          {rows.map((row, index) => <div className={styles.batch} key={row.key} data-batch-label={`Batch ${index + 1}`}><div className={styles.rowHeading}><h4>Batch {index + 1} checks</h4></div><div className={styles.grid}>
            {product && <LabelCheck allergens={allergens} checked={row.sameLabel} onChange={(sameLabel) => update(row.key, { sameLabel })} />}
            <Field label="Accepted-stock storage (optional)"><select value={row.storageId} onChange={(event) => update(row.key, { storageId: event.target.value })}><option value="">Not assigned</option>{storage.filter((item) => !item.quarantine).map((item) => <option key={item.id} value={item.id}>{item.name} · {item.type.toLowerCase()}</option>)}</select></Field>
            <Field label="Quarantine storage (optional)"><select value={row.quarantineStorageId} onChange={(event) => update(row.key, { quarantineStorageId: event.target.value })}><option value="">Not assigned</option>{storage.filter((item) => item.quarantine).map((item) => <option key={item.id} value={item.id}>{item.name} · {item.type.toLowerCase()}</option>)}</select></Field>
            <Field label="Packaging condition"><select required={Number(row.accepted) > 0} value={row.packaging === "UNKNOWN" ? "" : row.packaging} onChange={(event) => update(row.key, { packaging: event.target.value as BatchDraft["packaging"] || "UNKNOWN" })}><option value="">Needs checking</option><option value="INTACT">Intact</option><option value="DAMAGED">Damaged</option><option value="OPENED">Opened / seal broken</option></select></Field>
            <Field label="Delivery temperature (°C), if applicable"><input type="number" required={Number(row.accepted) > 0 && temperatureRequired} min="-273.15" max="1000" step="0.01" value={row.temperature} onChange={(event) => update(row.key, { temperature: event.target.value })} /></Field>
            <Field label="Rejection / quarantine reason" wide><textarea required={Number(row.rejected) > 0 || Number(row.quarantined) > 0} maxLength={1000} value={row.reason} onChange={(event) => update(row.key, { reason: event.target.value })} /></Field>
            <Field label="Quality review note, if required" wide><textarea maxLength={1000} value={row.review} onChange={(event) => update(row.key, { review: event.target.value })} /><span className={styles.hint}>Best-before quality review does not override an expired use-by date.</span></Field>
          </div></div>)}
        </section>
        <section className={styles.section} aria-labelledby="stock-purchase-heading"><h3 id="stock-purchase-heading">Purchase information</h3>
          {rows.map((row, index) => <div className={styles.batch} key={row.key} data-batch-label={`Batch ${index + 1}`}><h4>Batch {index + 1} purchase cost</h4><div className={styles.inline}><label><input type="checkbox" checked={row.costKnown} onChange={(event) => update(row.key, { costKnown: event.target.checked })} />Purchase cost is known</label></div>
            {row.costKnown ? <div className={styles.grid}><Field label="Price basis"><select value={row.costBasis} onChange={(event) => update(row.key, { costBasis: event.target.value as BatchDraft["costBasis"] })}>{row.trackingMode === "PACKAGED" && <option value="PER_CONTAINER">Per container</option>}<option value="PER_UNIT">Per selected measurement unit</option><option value="TOTAL_BATCH">Total delivered batch</option></select></Field><Field label="Purchase price (£)"><input type="number" min="0" step="0.000001" required value={row.price} onChange={(event) => update(row.key, { price: event.target.value })} /><span className={styles.hint}>Zero means a confirmed zero-cost delivery.</span></Field></div> : <p className={styles.hint}>Unknown cost stays unknown and will be identified in inventory valuation.</p>}
          </div>)}
          <div className={styles.grid}><Field label="Invoice reference"><input maxLength={150} value={invoice} onChange={(event) => { setInvoice(event.target.value); dirty(); }} /></Field><Field label="Additional notes" wide><textarea maxLength={3000} value={notes} onChange={(event) => { setNotes(event.target.value); dirty(); }} /></Field></div>
        </section>
      </fieldset>
    </div>
    <div className={styles.footer}><StockSummary batches={preview} />
      {error && <div id={errorId} className={styles.error} role="alert" tabIndex={-1} ref={errorRef}><p>{error}</p>{Object.values(fieldErrors).length > 0 && <details><summary>Review {Object.keys(fieldErrors).length} {Object.keys(fieldErrors).length === 1 ? "field" : "fields"}</summary><ul>{Object.entries(fieldErrors).map(([name, message]) => <li key={name}>{message}</li>)}</ul></details>}{status === "uncertain" && <p>The outcome is not confirmed. Keep this draft unchanged and retry to recover the original result safely.</p>}</div>}
      <div className={styles.actions}>{error && status === "idle" && <Button type="button" variant="outline" onClick={() => { if (window.confirm("Discard this draft and start a new delivery? If this submission key was already used, check that delivery before registering it again.")) reset(); }}>Discard draft</Button>}<Button type="submit" disabled={status === "pending"}>{status === "pending" && <PrismLoader label="Registering stock…" />}{status === "pending" ? "Registering stock…" : status === "uncertain" ? "Retry same registration" : "Register stock"}</Button></div><p className={styles.hint}>Your identity and final quantities are verified on the server.</p></div>
  </form>;
}
