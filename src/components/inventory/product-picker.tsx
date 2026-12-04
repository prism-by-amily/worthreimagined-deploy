"use client";

import { useId, useState, type ComponentProps } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ProductDraft, ProductOption, ReferenceOrDraft } from "@/lib/inventory/types";
import styles from "./stock-form.module.css";

const blankProduct = (): ProductDraft => ({
  name: "", brand: null, categoryId: null, categoryName: null, barcode: null,
  packagingType: null, trackingMode: "PACKAGED", quantityPerContainer: null,
  unit: "EACH", storageType: "AMBIENT", storageInstructions: null,
  temperatureCheckRequired: false, minimumDeliveryTemperature: null,
  maximumDeliveryTemperature: null, manufacturerOpeningInstructions: null,
  openingLifeHours: null, openingRuleVerification: "UNKNOWN", safetyEvidence: null,
  allergens: null, allergenVerification: "UNKNOWN", minimumStockLevel: null,
});

type Props = {
  value: ReferenceOrDraft<ProductDraft> | null;
  onChange: (value: ReferenceOrDraft<ProductDraft> | null) => void;
  onDefaults?: (product: ProductDraft) => void;
  canManage: boolean;
  disabled?: boolean;
  selectionError?: string;
  acceptingStock?: boolean;
};

export function ProductPicker({ value, onChange, onDefaults, canManage, disabled = false, selectionError, acceptingStock = false }: Props) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ProductOption[]>([]);
  const [selected, setSelected] = useState<ProductOption | null>(null);
  const [busy, setBusy] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");
  const [allergenText, setAllergenText] = useState(value && "draft" in value ? value.draft.allergens?.join(", ") ?? "" : "");
  const draft = value && "draft" in value ? value.draft : null;
  const temperatureLimitsRequired = canManage && acceptingStock && Boolean(draft && (draft.temperatureCheckRequired || draft.storageType !== "AMBIENT"));

  async function search() {
    if (busy || disabled) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/products?q=${encodeURIComponent(query)}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to search products.");
      setResults(data.items); setSearched(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Check your connection and try again."); }
    finally { setBusy(false); }
  }

  function update<K extends keyof ProductDraft>(key: K, next: ProductDraft[K]) {
    if (!draft) return;
    const changed = { ...draft, [key]: next };
    if ((key === "manufacturerOpeningInstructions" || key === "openingLifeHours") && draft.openingRuleVerification === "VERIFIED") changed.openingRuleVerification = "UNVERIFIED";
    if (key === "allergens" && draft.allergenVerification === "VERIFIED") changed.allergenVerification = "UNVERIFIED";
    onChange({ draft: changed });
    onDefaults?.(changed);
  }

  function input(key: keyof ProductDraft, label: string, props: ComponentProps<"input"> = {}) {
    return <label className={styles.field}>{label}<input {...props} value={String(draft?.[key] ?? "")} onChange={(event) => update(key, (key === "name" ? event.target.value : event.target.value || null) as never)} /></label>;
  }

  const verifiedOptions = <><option value="UNKNOWN">Unknown</option><option value="UNVERIFIED">Recorded, awaiting verification</option>{canManage && <option value="VERIFIED">Verified against manufacturer information</option>}</>;

  return <div className={styles.subsection} data-stock-product data-invalid={Boolean(selectionError)}>
    <div className={styles.inline}>
      <Button type="button" variant="outline" aria-pressed={!draft} disabled={disabled} onClick={() => { if (draft) onChange(null); }}>Existing product</Button>
      <Button type="button" variant="outline" aria-pressed={Boolean(draft)} disabled={disabled} onClick={() => { const product = blankProduct(); onChange({ draft: product }); onDefaults?.(product); setSelected(null); setAllergenText(""); }}>Register new product</Button>
    </div>

    {!draft ? <>
      <label className={styles.field} htmlFor={`${id}-search`}>Product catalogue</label>
      <div className={styles.inline}>
        <input id={`${id}-search`} type="search" value={query} aria-invalid={selectionError ? true : undefined} aria-describedby={selectionError ? `${id}-error` : undefined} disabled={disabled || busy} placeholder="Search product name, brand or barcode" onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void search(); } }} />
        <Button type="button" variant="outline" onClick={() => void search()} disabled={disabled || busy}><Search size={17} aria-hidden="true" />{busy ? "Searching…" : "Search"}</Button>
      </div>
      {selectionError && <p id={`${id}-error`} className={styles.fieldError}>{selectionError}</p>}
      {error && <p role="alert" className={styles.hint}>{error}</p>}
      {value && "id" in value && <div className={styles.hint} role="status">
        <strong>{selected?.id === value.id ? selected.name : "Existing product selected"}</strong>
        {selected?.id === value.id && <p>{[selected.brand, selected.packagingType, selected.quantityPerContainer ? `${selected.quantityPerContainer} ${selected.unit.toLowerCase()} per container` : selected.unit.toLowerCase()].filter(Boolean).join(" · ")}</p>}
        {selected?.id === value.id && <p>Opening rule: {selected.openingRuleVerification.toLowerCase()}. Allergen information: {selected.allergenVerification.toLowerCase()}.</p>}
      </div>}
      {results.length > 0 && <ul className={styles.results} aria-label="Product search results">{results.map((product) => <li key={product.id}><button type="button" disabled={disabled} onClick={() => { setSelected(product); onChange({ id: product.id }); onDefaults?.(product); setResults([]); setSearched(false); }}><strong>{product.name}</strong><span>{[product.brand, product.barcode].filter(Boolean).join(" · ") || product.trackingMode.toLowerCase()}</span></button></li>)}</ul>}
      {searched && !results.length && <p className={styles.hint}>No products found. Try another search or register a new product.</p>}
    </> : <fieldset disabled={disabled} className={styles.grid}>
      {input("name", "Product name *", { required: true, maxLength: 150, autoComplete: "off" })}
      {input("brand", "Brand", { maxLength: 100 })}
      {input("categoryName", "Category", { maxLength: 100, placeholder: "For example, drinks" })}
      {input("barcode", "Barcode", { maxLength: 64, autoComplete: "off" })}
      {input("packagingType", "Packaging type", { maxLength: 80, placeholder: "For example, bottle or sack" })}
      <label className={styles.field}>Tracking mode<select value={draft.trackingMode} onChange={(event) => { const changed = { ...draft, trackingMode: event.target.value as ProductDraft["trackingMode"], quantityPerContainer: event.target.value === "BULK" ? null : draft.quantityPerContainer }; onChange({ draft: changed }); onDefaults?.(changed); }}><option value="PACKAGED">Individual containers</option><option value="BULK">Bulk or loose stock</option></select></label>
      {draft.trackingMode === "PACKAGED" && input("quantityPerContainer", "Quantity per container *", { required: true, type: "number", min: "0.000001", step: "0.000001" })}
      <label className={styles.field}>Measurement unit<select value={draft.unit} onChange={(event) => update("unit", event.target.value as ProductDraft["unit"])}><option value="EACH">Pieces / each</option><option value="G">Grams</option><option value="KG">Kilograms</option><option value="ML">Millilitres</option><option value="L">Litres</option></select></label>
      <label className={styles.field}>Required storage<select value={draft.storageType} onChange={(event) => update("storageType", event.target.value as ProductDraft["storageType"])}><option value="AMBIENT">Ambient</option><option value="CHILLED">Chilled</option><option value="FROZEN">Frozen</option></select></label>
      {input("minimumStockLevel", "Optional minimum stock level", { type: "number", min: "0", step: "0.000001" })}
      <label className={`${styles.field} ${styles.wide}`}>Manufacturer storage instructions<textarea value={draft.storageInstructions ?? ""} maxLength={2000} onChange={(event) => update("storageInstructions", event.target.value || null)} /></label>
      <label className={`${styles.inline} ${styles.wide}`}><input type="checkbox" checked={draft.temperatureCheckRequired} onChange={(event) => update("temperatureCheckRequired", event.target.checked)} />Delivery temperature check required</label>
      {draft.temperatureCheckRequired || draft.storageType !== "AMBIENT" ? <>
        <label className={styles.field}>Minimum delivery temperature °C<input type="number" step="0.01" min="-273.15" max="1000" required={temperatureLimitsRequired} disabled={!canManage} value={draft.minimumDeliveryTemperature ?? ""} onChange={(event) => update("minimumDeliveryTemperature", event.target.value || null)} /></label>
        <label className={styles.field}>Maximum delivery temperature °C<input type="number" step="0.01" min="-273.15" max="1000" required={temperatureLimitsRequired} disabled={!canManage} value={draft.maximumDeliveryTemperature ?? ""} onChange={(event) => update("maximumDeliveryTemperature", event.target.value || null)} /></label>
        <p className={`${styles.hint} ${styles.wide}`}>Use verified manufacturer or site requirements. No delivery limits are assumed.{!canManage && " An owner or admin must configure verified limits before chilled or frozen stock can be accepted."}</p>
      </> : null}
      <label className={`${styles.field} ${styles.wide}`}>Manufacturer opening instructions<textarea required={draft.openingRuleVerification === "VERIFIED"} value={draft.manufacturerOpeningInstructions ?? ""} maxLength={2000} placeholder="Record the label instructions, or leave unknown" onChange={(event) => update("manufacturerOpeningInstructions", event.target.value || null)} /></label>
      {input("openingLifeHours", "After-opening shelf life in hours", { required: draft.openingRuleVerification === "VERIFIED", type: "number", min: "0.001", step: "0.001", placeholder: "Only when stated and verified" })}
      <label className={styles.field}>Opening-rule verification<select value={draft.openingRuleVerification} onChange={(event) => update("openingRuleVerification", event.target.value as ProductDraft["openingRuleVerification"])}>{verifiedOptions}</select></label>
      <label className={`${styles.field} ${styles.wide}`}>Verification evidence<textarea required={temperatureLimitsRequired || draft.openingRuleVerification === "VERIFIED" || draft.allergenVerification === "VERIFIED"} value={draft.safetyEvidence ?? ""} maxLength={1000} placeholder="Manufacturer label, specification or other verified source" onChange={(event) => update("safetyEvidence", event.target.value || null)} /></label>
      <label className={`${styles.field} ${styles.wide}`}>Allergens and may-contain information<textarea required={draft.allergenVerification === "VERIFIED" && draft.allergens === null} value={allergenText} maxLength={2000} placeholder="Record each label statement, separated by commas; blank means unknown" onChange={(event) => { setAllergenText(event.target.value); update("allergens", event.target.value.trim() ? event.target.value.split(",").map((item) => item.trim()).filter(Boolean) : null); }} /></label>
      <label className={styles.field}>Allergen verification<select value={draft.allergenVerification} onChange={(event) => update("allergenVerification", event.target.value as ProductDraft["allergenVerification"])}>{verifiedOptions}</select></label>
      {canManage && <label className={styles.inline}><input type="checkbox" checked={Array.isArray(draft.allergens) && draft.allergens.length === 0 && draft.allergenVerification === "VERIFIED"} onChange={(event) => { setAllergenText(""); onChange({ draft: { ...draft, allergens: event.target.checked ? [] : null, allergenVerification: event.target.checked ? "VERIFIED" : "UNKNOWN" } }); }} />Verified no declared allergens</label>}
      <p className={`${styles.hint} ${styles.wide}`}>Missing opening rules stay unknown. Blank allergen information never means allergen-free. Catalogue changes do not alter historical batch records.</p>
    </fieldset>}
  </div>;
}
