import Link from "next/link";
import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight, Clock3, Lightbulb, Package, QrCode, Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/dashboard/format";
import { expiryNotice } from "@/lib/inventory/expiry";
import { openingDurationLabel } from "@/lib/inventory/opening-rules";
import { INVENTORY_PAGE_SIZE, inventoryFilters, inventoryHref, stockDate, stockMoney, stockQuantity, type InventoryItem, type InventoryListing } from "@/lib/inventory/listing";
import { RefreshInventory } from "./refresh-inventory";
import { StockActionSummary } from "@/components/expiry/stock-action-summary";
import { AllergenLine, AllergenWarning } from "@/components/allergens/allergen-line";
import { allergenWarnings, productAllergensHref } from "@/lib/allergens/allergens";
import styles from "./inventory-list.module.css";

const words = (value: string | null | undefined) => value ? value.toLowerCase().replaceAll("_", " ").replace(/^\w/, (letter) => letter.toUpperCase()) : "Not recorded";
const flags: Record<string, string> = {
  MANUFACTURER_BATCH_UNAVAILABLE: "Manufacturer batch number unavailable",
  OPENING_RULE_UNVERIFIED: "Opening instructions need verification",
  PRINTED_DATE_UNVERIFIED: "Printed date needs verification",
  PACKAGING_REQUIRES_REVIEW: "Packaging requires review",
  DELIVERY_TEMPERATURE_REQUIRES_REVIEW: "Delivery temperature requires review",
};

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><dt>{label}</dt><dd>{children ?? "Not recorded"}</dd></div>;
}

function BatchDetails({ item, timeZone }: { item: InventoryItem; timeZone: string }) {
  const product = item.product;
  return <div className={styles.details}>
    <section aria-labelledby={`allergens-${item.id}`}><div className={styles.productHeading}><h3 id={`allergens-${item.id}`}>Allergens</h3><Button asChild variant="outline" className={styles.openingRuleButton}><Link href={productAllergensHref(item.productId)}>{item.allergens.status === "CONFIRMED" ? "See label checks" : "Check allergens"}<ArrowRight size={16} aria-hidden="true" /></Link></Button></div>
      {item.allergens.label ? <p><AllergenLine label={item.allergens.label} /></p> : <AllergenWarning allergens={item.allergens} advice="Read the pack label before using it. It can’t be offered to anyone until this is checked." />}
    </section>
    <section aria-labelledby={`product-${item.id}`}><div className={styles.productHeading}><h3 id={`product-${item.id}`}>Product details</h3><Button asChild className={styles.openingRuleButton}><Link href={`/inventory/products/${item.productId}/opening-rule`}><Clock3 size={16} aria-hidden="true" />Manage opening rule<ArrowRight size={16} aria-hidden="true" /></Link></Button></div><p className={styles.hint}>Product information recorded when this batch was registered.</p>
      <dl className={styles.detailGrid}>
        <Detail label="Product name">{product.name ?? item.name}</Detail><Detail label="Brand">{product.brand}</Detail>
        <Detail label="Barcode">{product.barcode}</Detail><Detail label="Packaging">{product.packagingType}</Detail>
        <Detail label="Tracking">{item.trackingMode === "PACKAGED" ? "Individual containers" : "Bulk or loose stock"}</Detail>
        <Detail label="Quantity per container">{item.quantityPerContainer ? stockQuantity(item.quantityPerContainer, item.unit) : "Not applicable"}</Detail>
        <Detail label="Required storage">{words(product.storageType)}</Detail><Detail label="Storage instructions">{product.storageInstructions}</Detail>
        <Detail label="Manufacturer opening instructions">{product.manufacturerOpeningInstructions}</Detail>
        <Detail label="Shelf life after opening">{openingDurationLabel(product.openingLifeHours ?? null)}</Detail>
        <Detail label="Storage after opening">{words(product.afterOpeningStorageType)}</Detail><Detail label="Storage instructions after opening">{product.afterOpeningStorageInstructions}</Detail><Detail label="Opening-rule evidence">{product.openingRuleEvidence}</Detail>
        <Detail label="Opening-rule verification">{words(product.openingRuleVerification)}</Detail><Detail label="Delivery-limit evidence">{product.safetyEvidence}</Detail>
      </dl>
    </section>
    <section aria-labelledby={`delivery-${item.id}`}><h3 id={`delivery-${item.id}`}>Batch and delivery</h3>
      <dl className={styles.detailGrid}>
        <Detail label="Batch reference">{item.code}</Detail><Detail label="Manufacturer batch number">{item.manufacturerBatchNumber ?? item.missingBatchReason}</Detail>
        <Detail label="Supplier">{item.supplier}</Detail><Detail label={`Received (${timeZone})`}>{stockDate(item.receivedAt, timeZone, true)}</Detail>
        <Detail label="Delivered quantity">{stockQuantity(item.receivedQuantity, item.unit)}{item.receivedContainerCount !== null && <small>{formatCount(item.receivedContainerCount)} containers received</small>}</Detail>
        <Detail label="Accepted at delivery">{stockQuantity(item.acceptedQuantity, item.unit)}{item.acceptedContainerCount !== null && <small>{formatCount(item.acceptedContainerCount)} containers</small>}</Detail>
        <Detail label="Quarantined at delivery">{stockQuantity(item.quarantinedQuantity, item.unit)}{item.quarantinedContainerCount !== null && <small>{formatCount(item.quarantinedContainerCount)} containers</small>}</Detail>
        <Detail label="Rejected at delivery">{stockQuantity(item.rejectedQuantity, item.unit)}{item.rejectedContainerCount !== null && <small>{formatCount(item.rejectedContainerCount)} containers</small>}</Detail>
        <Detail label="Quantity quality">{words(item.quantityQuality)}</Detail><Detail label="Accepted-stock storage">{item.storage}</Detail><Detail label="Quarantine storage">{item.quarantineStorage}</Detail>
        <Detail label="Packaging condition">{words(item.packagingCondition)}</Detail><Detail label="Delivery temperature">{item.deliveryTemperature !== null ? `${item.deliveryTemperature} °C` : "Not recorded"}</Detail>
        {item.missingDateReason && <Detail label="Date explanation">{item.missingDateReason}</Detail>}
        {item.dispositionReason && <Detail label="Rejection / quarantine reason">{item.dispositionReason}</Detail>}
        {item.qualityReviewNote && <Detail label="Quality review">{item.qualityReviewNote}</Detail>}
      </dl>
    </section>
    <section aria-labelledby={`purchase-${item.id}`}><h3 id={`purchase-${item.id}`}>Purchase information</h3>
      <dl className={styles.detailGrid}>
        <Detail label="Invoice reference">{item.invoiceReference}</Detail><Detail label="Delivered batch cost">{stockMoney(item.totalPurchaseCost, item.currency)}</Detail>
        <Detail label="Price basis">{words(item.costBasis)}</Detail><Detail label="Recorded purchase price">{stockMoney(item.purchasePrice, item.currency)}</Detail>
        {item.notes && <Detail label="Delivery notes">{item.notes}</Detail>}
        <Detail label="Receipt reference">{item.receiptId}</Detail>
      </dl>
    </section>
    {item.verificationFlags.length > 0 && <aside className={styles.review}><h3>Checks to review</h3><ul>{item.verificationFlags.map((flag) => <li key={flag}>{flags[flag] ?? words(flag)}</li>)}</ul></aside>}
  </div>;
}

export function InventoryList({ listing }: { listing: InventoryListing }) {
  const { items, search, total, pages, timeZone, asOf } = listing;
  const filtered = Boolean(search.q || search.filter !== "all");
  return <div className={styles.inventory}>
    <form action="/inventory" method="get" className={styles.toolbar} role="search" aria-label="Search inventory">
      <label className={styles.search}>
        <span className="sr-only">Search inventory by product, batch, supplier or invoice</span>
        <span className={styles.searchIcon}><Search size={19} strokeWidth={1.8} aria-hidden="true" /></span>
        <input type="search" name="q" defaultValue={search.q} maxLength={150} placeholder="Search product, batch, supplier or invoice" />
      </label>
      <div className={styles.searchActions}>
        <label className={styles.filter}>
          <span className="sr-only">Stock filter</span>
          <SlidersHorizontal size={16} strokeWidth={1.8} aria-hidden="true" />
          <select name="filter" defaultValue={search.filter}>{inventoryFilters.map((filter) => <option key={filter.value} value={filter.value}>{filter.label}</option>)}</select>
          <ChevronDown className={styles.filterChevron} size={15} aria-hidden="true" />
        </label>
        <Button type="submit" className={styles.searchButton}>Search<ArrowRight size={16} aria-hidden="true" /></Button>
        {filtered && <Link href="/inventory" className={styles.clearFilters}><X size={15} aria-hidden="true" /><span>Clear filters</span></Link>}
      </div>
    </form>
    <div className={styles.listHeading}><div><h2>{formatCount(total)} registered {total === 1 ? "batch" : "batches"}{filtered ? " found" : ""}</h2></div><RefreshInventory /></div>
    {items.length === 0 ? <section className={styles.empty}><Package size={32} strokeWidth={1.5} aria-hidden="true" /><h3>{filtered ? "No matching stock" : "No stock registered yet"}</h3><p>{filtered ? "Try a different product name, batch number or stock filter." : "Use Add stock in the header to register your first delivery for this restaurant."}</p>{filtered && <Link href="/inventory">Show all batches</Link>}</section> : <>
      <div className={styles.columns} aria-hidden="true"><span>Product / batch</span><span>Stock remaining</span><span>Printed date</span><span>Storage</span><span /></div>
      <ul className={styles.list} aria-label="Registered stock batches">{items.map((item) => {
        const expired = item.printedDeadlineAt && item.printedDeadlineAt <= asOf;
        const dateUnverified = item.dateType === "UNKNOWN" || (item.dateType !== "NOT_APPLICABLE" && !item.printedExpiryDate);
        const retained = Number(item.acceptedRemaining) > 0 || Number(item.quarantinedRemaining) > 0;
        const expiry = retained ? expiryNotice(item.dateType, item.printedExpiryDate, asOf, timeZone) : null;
        return <li key={item.id} className={styles.batchCard} data-expiry={expiry?.tone}><details className={styles.batch} data-expiry={expiry?.tone}>
          <summary className={styles.batchSummary} aria-label={`View product details for ${item.name}, batch ${item.manufacturerBatchNumber ?? item.code}${expiry ? `, ${expiry.label}` : ""}`}>
            <div className={styles.product}><strong>{item.name}</strong><span>{[item.brand, item.category].filter(Boolean).join(" · ") || item.supplier}</span>{expiry && <span className={styles.expiryBadge} data-tone={expiry.tone}><Clock3 size={13} aria-hidden="true" /><span>{expiry.label}</span></span>}{retained && item.allergens.status !== "CONFIRMED" && <span className={styles.attention}>{allergenWarnings[item.allergens.status]}</span>}<span className={styles.batchCode}>Batch {item.manufacturerBatchNumber ?? item.code}</span><StockActionSummary plan={item.action} timeZone={timeZone} unit={item.unit} /></div>
            <div className={styles.quantity}><span className={styles.mobileLabel}>Stock remaining</span><strong>{stockQuantity(item.acceptedRemaining, item.unit)}</strong><span>Accepted remaining</span>{item.quarantinedRemaining !== "0" && <span className={styles.attention}>{stockQuantity(item.quarantinedRemaining, item.unit)} quarantined</span>}{item.trackingMode === "PACKAGED" && <span>{formatCount(item.remainingContainerCount)} containers retained</span>}{item.quantityQuality === "ESTIMATED" && <span className={styles.badge}>Estimated quantity</span>}</div>
            <div className={styles.date}><span className={styles.mobileLabel}>Printed date</span><strong>{item.dateType === "NOT_APPLICABLE" ? "Not applicable" : stockDate(item.printedExpiryDate, timeZone)}</strong>{item.dateType !== "NOT_APPLICABLE" && <span>{words(item.dateType)}</span>}{expired && !expiry && <span className={item.dateType === "USE_BY" ? styles.critical : styles.attention}>{item.dateType === "USE_BY" ? "Use-by passed" : "Best-before passed"}</span>}{dateUnverified && <span className={styles.attention}>Date needs verification</span>}</div>
            <div className={styles.storage}><span className={styles.mobileLabel}>Storage</span><strong>{item.storage ?? item.quarantineStorage ?? (retained ? "Not assigned" : "No retained stock")}</strong>{item.quarantineStorage && item.storage && <span>Quarantine: {item.quarantineStorage}</span>}<span>{item.supplier}</span></div>
            <ChevronDown className={styles.chevron} size={18} aria-hidden="true" />
          </summary>
          <BatchDetails item={item} timeZone={timeZone} />
          {item.action && <div className={styles.batchActions}><p>Action plan recorded for this batch.</p><Button asChild variant="outline"><Link href={`/expiry-management?${new URLSearchParams({ q: item.code })}`}>View action plan<ArrowRight size={16} aria-hidden="true" /></Link></Button></div>}
        </details>
          {item.trackingMode === "PACKAGED" && <div className={styles.batchActions}>
            <p>View and print a QR label for each container.</p>
            <Button asChild variant="outline" className={styles.qrButton}><Link href={`/inventory/batches/${item.id}/labels`} aria-label={`QR labels for ${item.name}, batch ${item.manufacturerBatchNumber ?? item.code}`}><QrCode size={17} aria-hidden="true" />QR labels</Link></Button>
          </div>}
        </li>;
      })}</ul>
      <nav className={styles.pagination} aria-label="Inventory pages"><span>Showing {formatCount((search.page - 1) * INVENTORY_PAGE_SIZE + 1)}–{formatCount(Math.min(search.page * INVENTORY_PAGE_SIZE, total))} of {formatCount(total)}</span><div>{search.page > 1 && <Button asChild variant="outline"><Link href={inventoryHref(search, search.page - 1)}><ChevronLeft size={16} aria-hidden="true" />Previous</Link></Button>}<span>Page {formatCount(search.page)} of {formatCount(pages)}</span>{search.page < pages && <Button asChild variant="outline"><Link href={inventoryHref(search, search.page + 1)}>Next<ChevronRight size={16} aria-hidden="true" /></Link></Button>}</div></nav>
    </>}
    <details className={styles.insights}>
      <summary className={styles.insightsTrigger}>
        <Lightbulb size={17} strokeWidth={1.8} aria-hidden="true" />
        <span>Inventory insights</span>
        <ChevronDown className={styles.insightsChevron} size={14} aria-hidden="true" />
      </summary>
      <div className={styles.insightsContent}>
        <ul>
          <li>Expiry reminders cover today and the next 10 days in the restaurant’s timezone.</li>
          <li>Quantities reflect accepted and quarantined stock remaining.</li>
          <li>Rejected amounts and delivery costs are recorded in each batch’s details.</li>
          <li>Printed dates and checks still apply.</li>
        </ul>
      </div>
    </details>
  </div>;
}
