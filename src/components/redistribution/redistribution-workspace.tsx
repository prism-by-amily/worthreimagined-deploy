"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ArrowUpRight, CalendarClock, ChevronRight, CircleCheck, Clock3, HandHeart, MapPin, Package, Plus, Search, ShoppingBag, Trash2, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { StockActionSummary } from "@/components/expiry/stock-action-summary";
import { ExpiryRefresh } from "@/components/expiry/expiry-refresh";
import { expiryDates } from "@/lib/expiry/presentation";
import { inventoryRequest, messageFor } from "@/components/inventory/client-api";
import { stockDate, stockQuantity } from "@/lib/inventory/listing";
import { audienceLabels, offerHref, offerStatuses, offerUnit, type CandidateListing, type OfferListing, type OfferView } from "@/lib/redistribution/offers";
import { CreateOfferForm } from "./create-offer-form";
import styles from "./redistribution.module.css";

export function RedistributionWorkspace({ listing }: { listing: OfferListing }) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [candidates, setCandidates] = useState<CandidateListing | null>(null);
  const [initialPlanId, setInitialPlanId] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState(false);
  const [selected, setSelected] = useState<OfferView | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletedOffer, setDeletedOffer] = useState<OfferView | null>(null);
  const [deletionAction, setDeletionAction] = useState<"delete" | "restore" | null>(null);
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const generation = useRef(0);
  const busy = useRef(false);
  const { items, counts, search, timeZone } = listing;
  const total = Object.entries(counts).reduce((sum, [status, value]) => status === "DELETED" ? sum : sum + value, 0);
  const filtered = Boolean(search.q || search.status !== "all" || search.mode !== "all");
  const upcomingDeadlines = items.flatMap((row) => [row.collectionEnd, row.stock.plan.dueAt, row.stock.printedDeadlineAt]).filter((value): value is string => value !== null && Date.parse(value) > Date.parse(listing.asOf));
  const refreshAt = new Date(Math.min(Date.parse(expiryDates(listing.asOf, timeZone).refreshAt), ...upcomingDeadlines.map((value) => Date.parse(value)))).toISOString();
  const money = (row: OfferView) => new Intl.NumberFormat("en-GB", { style: "currency", currency: row.currency }).format(row.priceMinor / 100);
  const collection = (row: OfferView) => row.collectionStart && row.collectionEnd ? `${stockDate(row.collectionStart, timeZone, true)} – ${stockDate(row.collectionEnd, timeZone, true)}` : `Plan due ${stockDate(row.stock.plan.dueAt, timeZone, true)}`;

  async function openCreate(planId?: string) {
    const current = ++generation.current;
    setCreateOpen(true); setInitialPlanId(planId); setCandidates(null); setError(""); setLoading(true);
    try {
      const [result, selectedPlan] = await Promise.all([
        inventoryRequest<CandidateListing>("/api/redistribution/candidates"),
        planId ? inventoryRequest<CandidateListing>(`/api/redistribution/candidates?planId=${encodeURIComponent(planId)}`) : Promise.resolve(null),
      ]);
      if (result.locationId !== listing.locationId) throw new Error("The restaurant changed. Refresh and reopen Create offer.");
      if (selectedPlan?.items[0] && !result.items.some((stock) => stock.plan.id === planId)) result.items.unshift(selectedPlan.items[0]);
      if (current === generation.current) setCandidates(result);
    } catch (cause) { if (current === generation.current) setError(messageFor(cause)); }
    finally { if (current === generation.current) setLoading(false); }
  }
  async function cancel() {
    if (!selected || busy.current) return;
    busy.current = true; setPending(true); setError("");
    try {
      await inventoryRequest(`/api/redistribution/offers/${selected.id}/cancel`, { method: "POST", body: JSON.stringify({ expectedLocationId: listing.locationId }) });
      setSelected(null); setDeletedOffer(null); setAnnouncement("Offer cancelled. Its allocation has been released."); router.refresh();
    } catch (cause) { setError(messageFor(cause)); }
    finally { busy.current = false; setPending(false); }
  }
  function askToDelete(offer: OfferView) {
    setSelected(offer); setConfirmDelete(true); setError("");
  }
  async function changeDeletion(action: "delete" | "restore", offer: OfferView) {
    if (busy.current) return;
    busy.current = true; setPending(true); setDeletionAction(action); setError("");
    try {
      await inventoryRequest(`/api/redistribution/offers/${offer.id}${action === "restore" ? "/restore" : ""}`, { method: action === "delete" ? "DELETE" : "POST", body: JSON.stringify({ expectedLocationId: listing.locationId }) });
      setSelected(null); setConfirmDelete(false); setDeletedOffer(action === "delete" ? offer : null);
      setAnnouncement(action === "delete" ? "Offer deleted. Its allocation has been released." : "Offer restored."); router.refresh();
    } catch (cause) { setError(messageFor(cause)); }
    finally { busy.current = false; setPending(false); setDeletionAction(null); }
  }
  return <div className={styles.workspace}>
    <div className={styles.heading}><div className="app-page-heading"><span className="app-eyebrow">A little surplus. A new possibility.</span><h1>Redistribution</h1><p>Give good food its next purpose.</p></div><div className={styles.headerActions}><ExpiryRefresh asOf={listing.asOf} refreshAt={refreshAt} />{listing.canManage && <Button type="button" className={styles.createButton} onClick={() => void openCreate()} aria-haspopup="dialog" aria-controls="create-offer"><Plus size={18} aria-hidden="true" />Create offer</Button>}</div></div>
    <section aria-label="Redistribution summary" className={styles.summary}>
      <Link href={offerHref(search, { status: "PLANNED", mode: "all" })} className={styles.summaryCard}><div><span className={styles.summaryLabel}>Planned for redistribution</span><strong>{counts.PLANNED}</strong><p>Choose a batch to create its offer</p></div><span className={styles.summaryIcon}><CalendarClock size={23} aria-hidden="true" /></span></Link>
      <Link href={offerHref(search, { status: "AVAILABLE" })} className={styles.summaryCard}><div><span className={styles.summaryLabel}>Available offers</span><strong>{counts.AVAILABLE}</strong><p>Ready to arrange collection</p></div><span className={styles.summaryIcon}><ArrowUpRight size={23} aria-hidden="true" /></span></Link>
      <div className={styles.summaryCard}><div><span className={styles.summaryLabel}>Needs attention</span><strong>{counts.NEEDS_REVIEW + counts.EXPIRED}</strong><p>Changed stock or collection windows</p></div><span className={styles.summaryIcon} data-tone="amber"><Clock3 size={22} aria-hidden="true" /></span></div>
    </section>
    <section className={styles.offersSection} aria-labelledby="offers-heading">
      <div className={styles.sectionHeading}><div><h2 id="offers-heading">Your offers <span>{search.status === "DELETED" ? counts.DELETED : total}</span></h2><p>Planned batches and saved offers, together.</p></div><span className={styles.scopeLabel}><MapPin size={14} aria-hidden="true" />{listing.locationName}</span></div>
      <nav className={styles.statusFilters} aria-label="Filter offers by status"><Link href={offerHref(search, { status: "all" })} aria-current={search.status === "all" ? "page" : undefined}>All <span>{total}</span></Link>{Object.entries(offerStatuses).map(([value, label]) => <Link key={value} href={offerHref(search, { status: value as keyof typeof offerStatuses })} aria-current={search.status === value ? "page" : undefined}>{label}<span>{counts[value as keyof typeof offerStatuses]}</span></Link>)}</nav>
      <form action="/redistribution" method="get" className={styles.toolbar} key={`${search.q}-${search.status}-${search.mode}`}>
        {search.status !== "all" && <input type="hidden" name="status" value={search.status} />}
        <label className={styles.search}><Search size={18} aria-hidden="true" /><span className="sr-only">Search offers by product or batch</span><input type="search" name="q" maxLength={150} defaultValue={search.q} placeholder="Search products or batches…" /></label>
        <label className={styles.filterControls}><span className="sr-only">Offer type</span><select name="mode" defaultValue={search.mode}><option value="all">All offer types</option><option value="DONATION">Donations</option><option value="SALE">Discounted sales</option></select></label><Button variant="outline">Search</Button>
      </form>
      <div className={styles.resultsLine}><p role="status">{listing.total} {listing.total === 1 ? "result" : "results"}{listing.pages > 1 ? ` · Page ${search.page} of ${listing.pages}` : ""}</p>{filtered && <Link href="/redistribution">Clear filters</Link>}</div>
      <div className={styles.announcement} role="status">{announcement && <><CircleCheck size={17} aria-hidden="true" /><span>{announcement}</span>{deletedOffer && <button type="button" className={styles.undoButton} disabled={pending} onClick={() => void changeDeletion("restore", deletedOffer)}><Undo2 size={15} aria-hidden="true" />{deletionAction === "restore" ? "Restoring…" : "Undo"}</button>}<button type="button" aria-label="Dismiss confirmation" onClick={() => setAnnouncement("")}><X size={16} aria-hidden="true" /></button></>}</div>
      {error && !selected && !createOpen && <p className={styles.formError} role="alert">{error}</p>}
      {items.length ? <div className={styles.tableWrap}><table className={styles.table}><caption className="sr-only">Redistribution plans and saved offers for this restaurant</caption><thead><tr><th scope="col">Product & batch</th><th scope="col">Quantity</th><th scope="col">Offer</th><th scope="col">Collection</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead><tbody>{items.map((row) => <tr key={`${row.source}-${row.id}`}>
        <th scope="row"><div className={styles.foodCell}><span className={styles.itemIcon}><Package size={21} strokeWidth={1.6} aria-hidden="true" /></span><div><strong>{row.stock.name}</strong><span>Batch {row.stock.batchLabel}</span><div className={styles.productPlan}><StockActionSummary plan={row.stock.plan} unit={row.stock.unit} timeZone={timeZone} /></div></div></div></th>
        <td data-label="Quantity"><strong className={styles.quantity}>{stockQuantity(row.quantity, row.stock.unit)}</strong><span className={styles.cellNote}>{row.source === "plan" ? "Remaining to offer" : "Allocated to this offer"}</span></td>
        <td data-label="Offer">{row.mode ? <span className={styles.offerMode} data-mode={row.mode}>{row.mode === "DONATION" ? <HandHeart size={14} aria-hidden="true" /> : <ShoppingBag size={14} aria-hidden="true" />}{row.mode === "DONATION" ? "Donation" : `${money(row)} / ${offerUnit(row.stock.unit).label}`}</span> : <span className={styles.cellNote}>Choose offer details</span>}</td>
        <td data-label="Collection"><span className={styles.collection}>{collection(row)}</span><span className={styles.cellNote}>{listing.locationName}</span></td>
        <td data-label="Status"><span className={styles.statusBadge} data-status={row.status}><span />{offerStatuses[row.status]}</span>{row.source === "plan" && row.stock.blocked && <span className={styles.cellNote}>{row.stock.blocked}</span>}{row.status === "NEEDS_REVIEW" && <span className={styles.cellNote}>Check the current stock and action plan</span>}</td>
        <td className={styles.viewCell}>{row.source === "plan" ? listing.canManage && !row.stock.blocked ? <Button type="button" variant="outline" className={styles.rowCreate} onClick={() => void openCreate(row.id)}>Create offer</Button> : <Link href={`/expiry-management?${new URLSearchParams({ q: row.stock.batchCode })}`}>Review plan →</Link> : <div className={styles.rowActions}><button type="button" className={styles.viewButton} disabled={pending} aria-label={`View ${row.stock.name} offer`} onClick={() => { setSelected(row); setConfirmDelete(false); setError(""); }}><span>View offer</span><ChevronRight size={16} aria-hidden="true" /></button>{listing.canManage && (row.status === "DELETED" ? <Button type="button" variant="outline" className={styles.rowCreate} disabled={pending} onClick={() => void changeDeletion("restore", row)}><Undo2 size={14} aria-hidden="true" />Restore</Button> : <Button type="button" variant="outline" className={styles.deleteButton} disabled={pending} aria-label={`Delete ${row.stock.name} offer`} onClick={() => askToDelete(row)}><Trash2 size={14} aria-hidden="true" />Delete</Button>)}</div>}</td>
      </tr>)}</tbody></table></div> : <div className={styles.empty}><Package size={28} strokeWidth={1.5} aria-hidden="true" /><h3>{filtered ? "No matching offers" : "No redistribution plans yet"}</h3><p>{filtered ? "Try another search or clear your filters." : "Choose Plan redistribution for stock in Expiry Management. It will appear here ready to offer."}</p><Link href={filtered ? "/redistribution" : "/expiry-management"}>{filtered ? "Clear filters" : "Open Expiry Management →"}</Link></div>}
      {listing.pages > 1 && <nav className={styles.planPages} aria-label="Offer pages">{search.page > 1 && <Link href={offerHref(search, { page: search.page - 1 })}>Previous</Link>}<span>Page {search.page} of {listing.pages}</span>{search.page < listing.pages && <Link href={offerHref(search, { page: search.page + 1 })}>Next</Link>}</nav>}
    </section>
    <Dialog id="create-offer" title="Create offer" className={styles.offerDialog} open={createOpen} onClose={() => { if (!pending) { generation.current++; setCreateOpen(false); } }}>
      {loading ? <p className={styles.formIntro} role="status">Loading planned stock…</p> : candidates ? <CreateOfferForm initial={candidates} initialPlanId={initialPlanId} locationId={listing.locationId} onPending={setPending} onCancel={() => setCreateOpen(false)} onCreate={() => { setCreateOpen(false); setDeletedOffer(null); setAnnouncement("Offer created and saved."); router.push("/redistribution"); router.refresh(); }} /> : <><p className={styles.formError} role="alert">{error}</p><Button onClick={() => void openCreate(initialPlanId)}>Try again</Button></>}
    </Dialog>
    <Dialog id="offer-details" title={confirmDelete ? "Delete offer?" : "Offer details"} className={styles.offerDialog} open={selected !== null} onClose={() => { if (!pending) setSelected(null); }}>
      {selected && (confirmDelete ? <div className={styles.details}><h3>{selected.stock.name}</h3><p>Batch {selected.stock.batchLabel} · {stockQuantity(selected.quantity, selected.stock.unit)}</p><p>This offer will move to Deleted and release its allocated quantity. You can restore it from the Deleted tab.</p>{error && <p className={styles.formError} role="alert">{error}</p>}<div className={styles.formActions}><Button type="button" variant="outline" disabled={pending} onClick={() => setSelected(null)}>Keep offer</Button><Button type="button" className={styles.confirmDeleteButton} disabled={pending} onClick={() => void changeDeletion("delete", selected)}><Trash2 size={16} aria-hidden="true" />{deletionAction === "delete" ? "Deleting…" : "Delete offer"}</Button></div></div> : <div className={styles.details}><span className={styles.statusBadge} data-status={selected.status}>{offerStatuses[selected.status]}</span><h3>{selected.stock.name}</h3><p>Batch {selected.stock.batchLabel} · {listing.locationName}</p><dl className={styles.detailGrid}>
        <div><dt>Quantity</dt><dd>{stockQuantity(selected.quantity, selected.stock.unit)}</dd></div><div><dt>Offer</dt><dd>{selected.mode === "DONATION" ? "Donation · Free" : `${money(selected)} per ${offerUnit(selected.stock.unit).label}`}</dd></div><div><dt>Available to</dt><dd>{selected.audience && audienceLabels[selected.audience]}</dd></div><div><dt>Collection</dt><dd>{collection(selected)} ({timeZone})</dd></div><div><dt>Declared allergens</dt><dd>{selected.stock.allergens}</dd></div><div><dt>Storage</dt><dd>{selected.stock.storage}</dd></div><div className={styles.detailFull}><dt>Collection notes</dt><dd>{selected.notes || "None recorded"}</dd></div>
      </dl><p className={styles.formNotice}>Arrange the recipient and collection directly. Cancelling or deleting releases this offer’s allocation. Stock and the action plan remain recorded separately.</p>{error && <p className={styles.formError} role="alert">{error}</p>}<div className={styles.formActions}>{listing.canManage && (selected.status === "DELETED" ? <Button type="button" variant="outline" disabled={pending} onClick={() => void changeDeletion("restore", selected)}><Undo2 size={16} aria-hidden="true" />{deletionAction === "restore" ? "Restoring…" : "Restore offer"}</Button> : <><Button type="button" variant="outline" className={styles.deleteButton} disabled={pending} onClick={() => askToDelete(selected)}><Trash2 size={16} aria-hidden="true" />Delete offer</Button>{selected.status !== "CANCELLED" && <Button type="button" variant="outline" disabled={pending} onClick={() => void cancel()}>{pending ? "Cancelling…" : "Cancel offer"}</Button>}</>)}<Button type="button" variant="outline" disabled={pending} onClick={() => setSelected(null)}>Close</Button></div></div>)}
    </Dialog>
  </div>;
}
