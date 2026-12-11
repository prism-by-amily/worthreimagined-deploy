"use client";

import { useState, type FormEvent } from "react";
import { Info, Package, ChefHat, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { audienceLabels, demoStock, formatQuantity, priceUnit, remainingDemoQuantity, type CollectionDay, type DemoOffer, type OfferAudience, type OfferMode } from "@/lib/redistribution/demo-data";
import styles from "./redistribution.module.css";

export function CreateOfferForm({ offers, onCreate, onCancel }: {
  offers: DemoOffer[];
  onCreate: (offer: DemoOffer) => void;
  onCancel: () => void;
}) {
  const [stockId, setStockId] = useState(demoStock[0].id);
  const [mode, setMode] = useState<OfferMode>("donation");
  const [error, setError] = useState("");
  const stock = demoStock.find((item) => item.id === stockId)!;
  const remaining = remainingDemoQuantity(stock, offers);
  const StockIcon = stock.kind === "meal" ? ChefHat : Package;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const quantity = Number(data.get("quantity"));
    const day = String(data.get("day")) as CollectionDay;
    const start = String(data.get("start"));
    const end = String(data.get("end"));
    const price = mode === "sale" ? String(data.get("price")) : "0";
    const pricePence = Math.round(Number(price) * 100);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > remaining) {
      setError(`Enter a quantity between ${stock.unit === "kg" ? "0.1 kg" : formatQuantity(1, stock.unit)} and ${formatQuantity(remaining, stock.unit)}.`);
      return;
    }
    if (stock.unit === "kg" ? Math.abs(quantity * 10 - Math.round(quantity * 10)) > 0.000001 : !Number.isInteger(quantity)) {
      setError(stock.unit === "kg" ? "Use increments of 0.1 kg." : "Enter a whole number of items.");
      return;
    }
    if (end <= start) { setError("Collection must end after its start time."); return; }
    if (day === "tomorrow" && stock.latestCollectionDay === "today") { setError("This item must be collected today."); return; }
    if (mode === "sale" && (!/^\d+(\.\d{1,2})?$/.test(price) || !Number.isFinite(pricePence) || pricePence < 1 || pricePence > 1000000)) {
      setError("Enter a price between £0.01 and £10,000, using at most two decimal places.");
      return;
    }
    onCreate({
      id: `DEMO-${1001 + offers.length}`, stockId, quantity, mode, pricePence,
      audience: String(data.get("audience")) as OfferAudience,
      day, start, end, status: "available", notes: String(data.get("notes") ?? "").trim(),
    });
  }

  return <form onSubmit={submit} className={styles.form}>
    <p className={styles.formIntro}>Choose sample stock and set up a collection offer.</p>
    <label className={styles.field}>Product or prepared meal
      <select name="stock" value={stockId} onChange={(event) => { setStockId(event.target.value); setError(""); }}>
        {(["product", "meal"] as const).map((kind) => <optgroup key={kind} label={kind === "product" ? "Products" : "Prepared meals"}>
          {demoStock.filter((item) => item.kind === kind).map((item) => <option key={item.id} value={item.id} disabled={remainingDemoQuantity(item, offers) === 0}>{item.name} · {formatQuantity(remainingDemoQuantity(item, offers), item.unit)} left</option>)}
        </optgroup>)}
      </select>
    </label>
    <div className={styles.stockPreview}>
      <span className={styles.itemIcon} data-kind={stock.kind}><StockIcon size={21} aria-hidden="true" /></span>
      <div><strong>{stock.location}</strong><p>{stock.origin} · {stock.dateLabel}</p><p>{stock.allergens}</p></div>
    </div>
    <div className={styles.fieldGrid}>
      <label className={styles.field}>Quantity ({stock.unit})
        <input key={stockId} name="quantity" type="number" min={stock.unit === "kg" ? "0.1" : "1"} step={stock.unit === "kg" ? "0.1" : "1"} max={remaining} required placeholder="Enter quantity" aria-describedby="offer-stock-balance" />
        <span className={styles.fieldHint} id="offer-stock-balance">{formatQuantity(remaining, stock.unit)} available in demo stock</span>
      </label>
      <label className={styles.field}>Who can claim?
        <select name="audience" defaultValue="everyone">{Object.entries(audienceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      </label>
    </div>
    <fieldset className={styles.modeField}>
      <legend>Offer type</legend>
      <div className={styles.modeChoices}>
        <label><input type="radio" name="mode" value="donation" checked={mode === "donation"} onChange={() => { setMode("donation"); setError(""); }} /><span><strong>Donation</strong><small>Free to collect</small></span></label>
        <label><input type="radio" name="mode" value="sale" checked={mode === "sale"} onChange={() => { setMode("sale"); setError(""); }} /><span><strong>Discounted sale</strong><small>Set a price per {priceUnit(stock.unit)}</small></span></label>
      </div>
    </fieldset>
    {mode === "sale" && <label className={styles.field}>Price per {priceUnit(stock.unit)} (£)
      <input name="price" type="number" min="0.01" max="10000" step="0.01" placeholder="e.g. 1.50" required />
      <span className={styles.fieldHint}>Sample pricing only. No payments are taken.</span>
    </label>}
    <fieldset className={styles.collectionFields}>
      <legend>Collection window</legend>
      <div className={styles.timeGrid}>
        <label className={styles.field}>Day<select key={stockId} name="day" defaultValue="today"><option value="today">Today (demo)</option>{stock.latestCollectionDay === "tomorrow" && <option value="tomorrow">Tomorrow (demo)</option>}</select></label>
        <label className={styles.field}>From<input name="start" type="time" required defaultValue="14:00" /></label>
        <label className={styles.field}>Until<input name="end" type="time" required defaultValue="17:00" /></label>
      </div>
      <p className={styles.fieldHint}>Sample UK schedule. Collection is at the location shown above.</p>
    </fieldset>
    <label className={styles.field}>Collection notes <span className={styles.optional}>(optional)</span><textarea name="notes" rows={2} maxLength={300} placeholder="Packaging, collection point or transport instructions…" /></label>
    <p className={styles.formNotice}><Info size={16} aria-hidden="true" /><span>This creates a local demo offer. Nothing is published, reserved in real inventory or sent to recipients.</span></p>
    {error && <p className={styles.formError} role="alert">{error}</p>}
    <div className={styles.formActions}><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={remaining === 0}>Create demo offer<ArrowRight size={16} aria-hidden="true" /></Button></div>
  </form>;
}
