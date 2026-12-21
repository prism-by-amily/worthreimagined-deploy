"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ChevronRight, CircleCheck, Plus, Search, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ExpiryRefresh } from "@/components/expiry/expiry-refresh";
import { inventoryRequest, messageFor } from "@/components/inventory/client-api";
import { IngredientIllustration } from "@/components/stock/ingredient-illustration";
import { Pagination } from "@/components/stock/shared";
import outlook from "@/components/stock/outlook.module.css";
import { expiryDates } from "@/lib/expiry/presentation";
import { stockQuantity } from "@/lib/inventory/listing";
import { audienceLabels, collectionWindow, liveTotal, OFFER_PAGE_SIZE, offerGroups, offerHref, offerStatuses, type CandidateListing, type OfferListing, type OfferSearch, type OfferStatus, type OfferView } from "@/lib/redistribution/offers";
import { CreateOfferForm } from "./create-offer-form";
import { OfferDetails, offerTerms } from "./offer-details";
import { RedistributionFrame } from "./redistribution-frame";
import { CollectionAddress } from "./collection-address";
import styles from "./redistribution.module.css";

const groups: Record<OfferStatus, { title: string; hint?: string }> = {
  NEEDS_REVIEW: { title: "Needs review", hint: "The stock, plan or date changed. Check it before anyone collects." },
  PLANNED: { title: "Planned, waiting for an offer" },
  AVAILABLE: { title: "Open for collection" },
  EXPIRED: { title: "Collection time has passed", hint: "These no longer set any stock aside." },
  CANCELLED: { title: "Cancelled" },
  DELETED: { title: "Deleted", hint: "You can restore these." },
};
const keyOf = (row: OfferView) => `${row.source}-${row.id}`;
const clean = (query: string) => query.trim().slice(0, 150);

export function RedistributionWorkspace({ listing }: { listing: OfferListing }) {
  const { items, counts, search, timeZone, asOf, canManage, locationId } = listing;
  const router = useRouter();
  const [moving, startTransition] = useTransition();
  const [query, setQuery] = useState(search.q);
  const [sent, setSent] = useState(search.q);
  const [seen, setSeen] = useState(search.q);
  const [createOpen, setCreateOpen] = useState(false);
  const [candidates, setCandidates] = useState<CandidateListing | null>(null);
  const [initialPlanId, setInitialPlanId] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState(false);
  const [selected, setSelected] = useState<OfferView | null>(null);
  const [notice, setNotice] = useState<{ text: string; deleted?: OfferView } | null>(null);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const busy = useRef(false);

  // Follow a search that changed elsewhere, such as the Back button, without overwriting what is being typed.
  if (search.q !== seen && !moving) {
    setSeen(search.q);
    if (search.q !== sent) { setSent(search.q); setQuery(search.q); }
  }
  function go(changes: Partial<OfferSearch>) {
    const next = { q: clean(query), ...changes };
    setSent(next.q);
    startTransition(() => router.push(offerHref(search, next), { scroll: false }));
  }
  // Only typing waits; tiles, offer type and paging respond immediately.
  useEffect(() => {
    const q = clean(query);
    if (q === sent) return;
    const timer = window.setTimeout(() => {
      setSent(q);
      startTransition(() => router.replace(offerHref(search, { q }), { scroll: false }));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, sent, search, router]);

  const deadlines = items.flatMap(row => [row.collectionEnd, row.stock.plan.dueAt, row.stock.printedDeadlineAt]).filter((value): value is string => value !== null && Date.parse(value) > Date.parse(asOf));
  const refreshAt = new Date(Math.min(Date.parse(expiryDates(asOf, timeZone).refreshAt), ...deadlines.map(value => Date.parse(value)))).toISOString();
  const updated = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone }).format(new Date(asOf));
  const filtered = Boolean(search.q || search.status !== "all" || search.mode !== "all"), waiting = moving || clean(query) !== sent;
  // Show the latest version of an open offer, or the last one seen if it has left the list.
  const open = selected && (items.find(row => keyOf(row) === keyOf(selected)) ?? selected);
  function clear() { setQuery(""); go({ q: "", status: "all", mode: "all" }); }

  async function openCreate(planId?: string) {
    const current = ++generation.current;
    setSelected(null); setCreateOpen(true); setInitialPlanId(planId); setCandidates(null); setError(""); setLoading(true);
    try {
      const [result, plan] = await Promise.all([
        inventoryRequest<CandidateListing>("/api/redistribution/candidates"),
        planId ? inventoryRequest<CandidateListing>(`/api/redistribution/candidates?planId=${encodeURIComponent(planId)}`) : Promise.resolve(null),
      ]);
      if (result.locationId !== locationId) throw new Error("The restaurant changed. Refresh and reopen Create offer.");
      if (plan?.items[0] && !result.items.some(stock => stock.plan.id === planId)) result.items.unshift(plan.items[0]);
      if (current === generation.current) setCandidates(result);
    } catch (cause) { if (current === generation.current) setError(messageFor(cause)); }
    finally { if (current === generation.current) setLoading(false); }
  }
  async function change(action: "cancel" | "delete" | "restore", offer: OfferView) {
    if (busy.current) return;
    busy.current = true; setPending(true); setError("");
    try {
      await inventoryRequest(`/api/redistribution/offers/${offer.id}${action === "delete" ? "" : `/${action}`}`, { method: action === "delete" ? "DELETE" : "POST", body: JSON.stringify({ expectedLocationId: locationId }) });
      setSelected(null);
      setNotice(action === "delete" ? { text: "Offer deleted. Its food is free to offer again.", deleted: offer } : { text: action === "cancel" ? "Offer cancelled. Its food is free to offer again." : "Offer restored." });
      router.refresh();
    } catch (cause) { setError(messageFor(cause)); }
    finally { busy.current = false; setPending(false); }
  }
  function choose(row: OfferView) {
    if (row.source === "plan" && canManage && !row.stock.blocked) void openCreate(row.id);
    else { setError(""); setSelected(row); }
  }

  return <RedistributionFrame action={canManage && <Button type="button" className={styles.create} aria-haspopup="dialog" onClick={() => void openCreate()}><Plus size={18} aria-hidden="true" />Create offer</Button>}>
    <div className={`${outlook.tiles} ${styles.tiles}`} role="group" aria-label="Filter by status">{(["all", ...offerGroups] as const).map(status => { const count = status === "all" ? liveTotal(counts) : counts[status];
      return <button key={status} type="button" data-view={status} data-empty={count === 0} aria-pressed={search.status === status} onClick={() => go({ status })}><strong>{count}</strong><span>{status === "all" ? "All food" : offerStatuses[status]}</span></button>; })}</div>
    <CollectionAddress locationId={listing.locationId} address={listing.address} canManage={canManage} />

    <div role="status">{notice && <div className={styles.notice}><CircleCheck size={17} aria-hidden="true" /><p>{notice.text}</p>
      {notice.deleted && <button type="button" disabled={pending} onClick={() => void change("restore", notice.deleted!)}><Undo2 size={15} aria-hidden="true" />{pending ? "Restoring…" : "Undo"}</button>}
      <button type="button" aria-label="Dismiss message" onClick={() => setNotice(null)}><X size={16} aria-hidden="true" /></button></div>}</div>
    {error && !selected && !createOpen && <p className={styles.error} role="alert">{error}</p>}

    <section className={outlook.panel} aria-label="Planned food and offers">
      <div className={outlook.controls} role="search">
        <div className={outlook.search}><Search size={17} aria-hidden="true" /><input aria-label="Search products or batches" placeholder="Search products or batches" value={query} maxLength={150} onChange={event => setQuery(event.target.value)} />
          {query && <button type="button" aria-label="Clear search" onClick={() => { setQuery(""); go({ q: "" }); }}><X size={15} /></button>}</div>
        <select aria-label="Offer type" value={search.mode} onChange={event => go({ mode: event.target.value as OfferSearch["mode"] })}><option value="all">All offer types</option><option value="DONATION">Donations</option><option value="SALE">Discounted sales</option></select>
      </div>
      <div aria-busy={waiting} className={outlook.results}>
        {items.length ? <>
          <div className={`${outlook.columns} ${styles.columns}`} aria-hidden="true"><span>Product</span><span>Amount</span><span>Offer</span><span>Collection</span></div>
          {offerGroups.map(status => ({ status, ...groups[status], list: items.filter(row => row.status === status) })).filter(group => group.list.length).map(group => <section key={group.status} aria-label={group.title}>
            <div className={outlook.groupHead}><h2>{group.title}</h2>{group.hint && <p>{group.hint}</p>}</div>
            <ul>{group.list.map(row => { const { stock } = row, plan = row.source === "plan";
              const when = row.collectionStart && row.collectionEnd ? collectionWindow(row.collectionStart, row.collectionEnd, timeZone) : null, due = collectionWindow(stock.plan.dueAt, stock.plan.dueAt, timeZone);
              const terms = plan ? stock.blocked ? { title: "Can’t be offered yet", note: "Open to see why" } : { title: canManage ? "Create offer" : "No offer yet", note: canManage ? "" : "An owner or admin can add one" } : { title: offerTerms(row), note: row.audience ? audienceLabels[row.audience] : "" };
              return <li key={keyOf(row)}><button type="button" className={`${outlook.row} ${styles.row}`} aria-haspopup="dialog" onClick={() => choose(row)}>
                <span className={outlook.art}><IngredientIllustration name={stock.name} /></span>
                <span className={outlook.name}><strong>{stock.name}</strong><small>Batch {stock.batchLabel}</small></span>
                <span className={styles.amount}><strong>{stockQuantity(row.quantity, stock.unit)}</strong><small>{plan ? "left to offer" : row.status === "AVAILABLE" || row.status === "NEEDS_REVIEW" ? "set aside" : "was offered"}</small></span>
                <span className={styles.terms} data-tone={plan ? stock.blocked ? "warn" : canManage ? "act" : "quiet" : undefined}><strong>{terms.title}</strong>{terms.note && <small>{terms.note}</small>}</span>
                <span className={styles.when} data-past={["EXPIRED", "CANCELLED", "DELETED"].includes(row.status)}><strong>{when ? when.day : due.day}</strong><small>{when ? when.time : `Plan due by ${due.time.slice(0, 5)}`}</small></span>
                <ChevronRight size={16} aria-hidden="true" />
              </button></li>; })}</ul>
          </section>)}
        </> : filtered ? <div className={outlook.empty}><strong>No food matches</strong><button type="button" className={outlook.link} onClick={clear}>Clear filters</button></div>
          : <div className={outlook.empty}><strong>No food is planned for redistribution yet</strong><p>Choose redistribution for a batch in Expiry Management. It will appear here, ready to offer.</p><Link href="/expiry-management">Open Expiry Management</Link></div>}
      </div>
      <div className={outlook.foot}>
        <span role="status">{listing.total ? `${(search.page - 1) * OFFER_PAGE_SIZE + 1}–${Math.min(search.page * OFFER_PAGE_SIZE, listing.total)} of ${listing.total}` : "0 results"}</span>
        {listing.pages > 1 && <Pagination page={search.page} total={listing.total} size={OFFER_PAGE_SIZE} busy={waiting} onPage={page => go({ page })} />}
        <div className={styles.updated}><span>Updated {updated}</span><ExpiryRefresh asOf={asOf} refreshAt={refreshAt} /></div>
      </div>
    </section>
    <p className={outlook.uncounted}>Offers are saved for your restaurant only. Nobody is contacted, and stock doesn’t change until you record the handover.</p>

    <Dialog id="create-offer" title="Create offer" className={outlook.drawer} open={createOpen} onClose={() => { if (!pending) { generation.current++; setCreateOpen(false); setError(""); } }}>
      <div className={outlook.details}>{loading ? <p className={styles.fine} role="status">Loading planned food…</p> : candidates ? <CreateOfferForm initial={candidates} initialPlanId={initialPlanId} locationId={locationId} onPending={setPending} onCreate={() => { setCreateOpen(false); setNotice({ text: "Offer saved. It’s open for collection." }); router.push("/redistribution"); router.refresh(); }} />
        : <><p className={styles.error} role="alert">{error}</p><Button className={styles.save} onClick={() => void openCreate(initialPlanId)}>Try again</Button></>}</div>
    </Dialog>
    <Dialog id="offer-details" title={open?.source === "plan" ? "Planned food" : "Offer details"} className={outlook.drawer} open={open !== null} onClose={() => { if (!pending) { setSelected(null); setError(""); } }}>
      {open && <OfferDetails key={keyOf(open)} row={open} listing={listing} pending={pending} error={error} onChange={action => void change(action, open)} />}
    </Dialog>
  </RedistributionFrame>;
}
