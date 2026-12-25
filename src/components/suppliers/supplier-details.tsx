"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/stock/shared";
import { useStockRefresh } from "@/components/stock/use-stock-refresh";
import panels from "@/components/allergens/allergens.module.css";
import { productAllergensHref } from "@/lib/allergens/allergens";
import { stockDate, stockMoney, stockQuantity } from "@/lib/inventory/listing";
import { DELIVERY_PAGE_SIZE, problemLines, RECENT_DAYS, supplierPageHref, type DeliveredItem, type SupplierDetails as Details } from "@/lib/suppliers/suppliers";
import type { ExpectedDelivery } from "@/lib/suppliers/expected";
import { ChangeReport } from "./change-report";
import { ExpectedDeliveries } from "./expected-deliveries";
import { SaveFeedback, SupplierForm, useSupplierSave } from "./supplier-form";
import styles from "./suppliers.module.css";

const items = (count: number) => `${count} ${count === 1 ? "item" : "items"}`;
const dateWords = { USE_BY: "use-by", BEST_BEFORE: "best-before", NOT_APPLICABLE: "", UNKNOWN: "date" };
const checks = { VERIFIED: "Label checked", ON_HOLD: "On hold", NONE: "Never checked" };

export function SupplierDetails({ details, expected, now }: { details: Details; expected: ExpectedDelivery[]; now: string }) {
  const router = useRouter();
  const [reporting, setReporting] = useState(false);
  const [saved, setSaved] = useState("");
  const status = useRef<HTMLDivElement>(null);
  // The form that was just saved may have been long, leaving the message out of view.
  useEffect(() => { if (saved) status.current?.scrollIntoView({ block: "center" }); }, [saved]);
  useStockRefresh(useCallback(() => router.refresh(), [router]));
  const done = (message: string) => { setSaved(message); router.refresh(); };
  // On a phone the contact details come first: that is what someone standing at a bad delivery needs.
  return <><div ref={status} role="status" className={styles.status}>{saved && <p className={panels.saved}>{saved}</p>}</div><div className={styles.layout}>
    <aside className={`${panels.side} ${styles.top}`} aria-label="Contact and changes">
      <Contact key={details.supplier.revision} details={details} onSaved={done} />
      {!reporting && <section className={panels.panel} aria-labelledby="supplier-report"><div><h2 id="supplier-report">Did they change something?</h2><p className={panels.quiet}>If they report a new recipe or label, put every product it affects on allergen hold in one go.</p></div>
        <div className={panels.actions}><Button type="button" variant="outline" onClick={() => { setSaved(""); setReporting(true); }}>Report a change</Button></div></section>}
    </aside>
    <div className={`${panels.main} ${styles.middle}`}>
      {reporting && <ChangeReport details={details} onCancel={() => setReporting(false)} onSaved={(message) => { setReporting(false); done(message); }} />}
      <ExpectedDeliveries items={expected} locationId={details.locationId} locationName={details.locationName} timeZone={details.timeZone} now={now} supplier={details.supplier} />
      <Recent details={details} />
      <Deliveries details={details} />
    </div>
    <aside className={`${panels.side} ${styles.more}`} aria-label="Products and reported changes">
      <Products details={details} />
      <Reports details={details} />
    </aside>
  </div></>;
}

function Contact({ details, onSaved }: { details: Details; onSaved: (message: string) => void }) {
  const { supplier } = details;
  const [editing, setEditing] = useState(false);
  const base = { expectedLocationId: details.locationId, expectedRevision: supplier.revision }, path = `/api/suppliers/${supplier.id}`;
  const state = useSupplierSave((next) => onSaved(next.archived ? "Archived. It no longer appears when you register a delivery." : "Restored. You can choose it for deliveries again."));
  if (editing) return <section className={panels.panel} aria-label="Edit contact details"><h2>Contact details</h2><SupplierForm supplier={supplier} submitLabel="Save" confirmLabel="It’s a different supplier, save it"
    request={(draft) => ({ path, method: "PATCH", body: { ...base, action: "EDIT", ...draft } })} onSaved={() => { setEditing(false); onSaved("Contact details saved."); }} onCancel={() => setEditing(false)} /></section>;
  return <section className={panels.panel} aria-labelledby="supplier-contact">
    <div><h2 id="supplier-contact">Contact details</h2><p className={panels.quiet}>Shared by all your restaurants.</p></div>
    {supplier.archived && <p className={styles.notice}><strong>Archived.</strong> It can’t be chosen for new deliveries.</p>}
    {supplier.email || supplier.phone || supplier.accountReference ? <dl className={styles.details}>
      {supplier.phone && <div><dt>Phone</dt><dd><a href={`tel:${supplier.phone.replace(/[^\d+]/g, "")}`}>{supplier.phone}</a></dd></div>}
      {supplier.email && <div><dt>Email</dt><dd><a href={`mailto:${supplier.email}`}>{supplier.email}</a></dd></div>}
      {supplier.accountReference && <div><dt>Your account number</dt><dd>{supplier.accountReference}</dd></div>}
    </dl> : <p className={panels.quiet}>None saved. Add a phone number or email so anyone can report a problem quickly.</p>}
    <SaveFeedback state={state} confirmLabel="It’s a different supplier, restore it" />
    <div className={panels.actions}><Button type="button" variant="outline" disabled={state.pending} onClick={() => setEditing(true)}>Edit</Button>
      <Button type="button" variant="outline" disabled={state.pending} onClick={() => void state.save({ path, method: "PATCH", body: { ...base, action: supplier.archived ? "RESTORE" : "ARCHIVE" } })}>{state.pending ? "Saving…" : supplier.archived ? "Restore" : "Archive"}</Button></div>
  </section>;
}

function Recent({ details }: { details: Details }) {
  const { recent } = details;
  const kinds = [[recent.rejected, "rejected"], [recent.quarantined, "quarantined on arrival"], [recent.batch, "with no batch number"], [recent.date, "with no readable date"]].filter(([count]) => count);
  return <section className={panels.panel} aria-labelledby="supplier-recent"><div><h2 id="supplier-recent">Last {RECENT_DAYS} days</h2><p className={panels.quiet}>Deliveries to {details.locationName}.</p></div>
    {recent.deliveries ? <dl className={styles.facts}>
      <div><dt>Deliveries</dt><dd>{recent.deliveries}<small>{items(recent.items)}</small></dd></div>
      <div><dt>Problems</dt><dd>{recent.problems ? items(recent.problems) : "None recorded"}{kinds.length > 0 && <small>{kinds.map(([count, words]) => `${count} ${words}`).join(", ")}</small>}</dd></div>
      <div><dt>Recorded value of deliveries</dt><dd>{recent.values.length ? recent.values.map(({ currency, total }) => <span key={currency} style={{ display: "block" }}>{stockMoney(total, currency)}</span>) : "Not known"}<small>{recent.unpriced > 0 && `${items(recent.unpriced)} ${recent.unpriced === 1 ? "has" : "have"} no price. `}Includes rejected food, so it may not match what you paid.</small></dd></div>
    </dl> : <p className={panels.quiet}>Nothing delivered in the last {RECENT_DAYS} days.</p>}
  </section>;
}

function Item({ item }: { item: DeliveredItem }) {
  const problems = problemLines(item);
  return <div className={styles.item}><div><strong>{item.product}</strong><small>{[stockQuantity(item.received, item.unit), item.batchNumber && `batch ${item.batchNumber}`, item.printedDate && `${dateWords[item.dateType]} ${stockDate(item.printedDate, "UTC")}`].filter(Boolean).join(", ")}</small></div>
    {problems.length > 0 && <ul className={styles.problems} aria-label={`Problems with ${item.product}`}>{problems.map(({ text, reason }) => <li key={text}><b>{text}</b>{reason && `: ${reason}`}</li>)}</ul>}
  </div>;
}

function Deliveries({ details }: { details: Details }) {
  const { deliveries, page, pages, total, supplier, timeZone } = details;
  const router = useRouter();
  const [moving, startTransition] = useTransition();
  return <section className={panels.panel} aria-labelledby="supplier-deliveries" aria-busy={moving}><h2 id="supplier-deliveries">Deliveries</h2>
    {deliveries.length ? <ul className={styles.deliveries}>{deliveries.map((delivery) => <li key={delivery.id}>
      <div className={styles.deliveryHead}><span>{stockDate(delivery.receivedAt, timeZone, true)}{delivery.expectedAt && <small>Expected {stockDate(delivery.expectedAt, timeZone, true)}</small>}</span><span>{delivery.invoice ? `Invoice ${delivery.invoice}` : "No invoice number"}</span></div>
      {delivery.items.map((item) => <Item key={item.id} item={item} />)}
      {delivery.notes && <p className={panels.quiet} style={{ marginTop: ".6rem" }}>Notes: {delivery.notes}</p>}
    </li>)}</ul> : <p className={panels.quiet}>Nothing from {supplier.name} has been registered at {details.locationName}.</p>}
    {pages > 1 && <Pagination page={page} total={total} size={DELIVERY_PAGE_SIZE} busy={moving} onPage={(next) => startTransition(() => router.push(supplierPageHref(supplier.id, next), { scroll: false }))} />}
  </section>;
}

function Products({ details }: { details: Details }) {
  if (!details.products.length) return null;
  return <section className={panels.panel} aria-labelledby="supplier-products"><div><h2 id="supplier-products">Products</h2><p className={panels.quiet}>Delivered to {details.locationName}, with each one’s allergen check.</p></div>
    <ul className={styles.products}>{details.products.map((product) => { const check = product.check ?? "NONE"; return <li key={product.id}><span><strong>{product.name}</strong>{product.brand && <small>{product.brand}</small>}</span><Link href={productAllergensHref(product.id)} data-check={check}>{checks[check]}<span className="sr-only"> allergens for {product.name}</span></Link></li>; })}</ul>
    {details.moreProducts && <p className={panels.quiet}>Only the first {details.products.length} are listed.</p>}
  </section>;
}

function Reports({ details }: { details: Details }) {
  if (!details.reports.length) return null;
  return <section className={panels.panel} aria-labelledby="supplier-reports"><h2 id="supplier-reports">Reported changes</h2>
    <ol className={panels.history}>{details.reports.map((report) => <li key={report.id}><small>{stockDate(report.recordedAt, details.timeZone, true)}</small>{report.details}<small>{report.products.join(", ")}</small></li>)}</ol>
  </section>;
}
