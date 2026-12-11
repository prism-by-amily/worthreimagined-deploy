"use client";

import { useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Check, CheckCheck, ChefHat, ChevronRight, CircleCheck, Clock3, FlaskConical, HandHeart, MapPin, Package, Plus, Search, ShoppingBag, SlidersHorizontal, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { audienceLabels, demoOffers, demoStock, formatPrice, formatQuantity, priceUnit, statusLabels, type DemoOffer, type OfferKind, type OfferMode, type OfferStatus } from "@/lib/redistribution/demo-data";
import { CreateOfferForm } from "./create-offer-form";
import styles from "./redistribution.module.css";

const statusFilters = ["all", "available", "awaiting", "collected"] as const;

function collectionLabel(offer: DemoOffer) {
  return `${offer.day === "today" ? "Today" : "Tomorrow"}, ${offer.start}–${offer.end}`;
}

export function RedistributionWorkspace() {
  const [offers, setOffers] = useState<DemoOffer[]>(() => demoOffers.map((offer) => ({ ...offer })));
  const [status, setStatus] = useState<"all" | OfferStatus>("all");
  const [kind, setKind] = useState<"all" | OfferKind>("all");
  const [mode, setMode] = useState<"all" | OfferMode>("all");
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<DemoOffer | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const counts = {
    all: offers.length,
    available: offers.filter((offer) => offer.status === "available").length,
    awaiting: offers.filter((offer) => offer.status === "awaiting").length,
    collected: offers.filter((offer) => offer.status === "collected").length,
  };
  const query = search.trim().toLocaleLowerCase("en-GB");
  const filtered = offers.filter((offer) => {
    const stock = demoStock.find((item) => item.id === offer.stockId)!;
    return (status === "all" || offer.status === status)
      && (kind === "all" || stock.kind === kind)
      && (mode === "all" || offer.mode === mode)
      && (!query || `${stock.name} ${stock.origin} ${stock.location} ${offer.id} ${offer.recipient ?? ""}`.toLocaleLowerCase("en-GB").includes(query));
  });
  const hasFilters = status !== "all" || kind !== "all" || mode !== "all" || search !== "";
  const selectedStock = selected ? demoStock.find((item) => item.id === selected.stockId)! : null;

  function clearFilters() { setStatus("all"); setKind("all"); setMode("all"); setSearch(""); }
  function createOffer(offer: DemoOffer) {
    setOffers((current) => [offer, ...current]);
    setCreateOpen(false);
    clearFilters();
    setAnnouncement(`${demoStock.find((stock) => stock.id === offer.stockId)!.name}: demo offer ${offer.id} created.`);
  }

  return <div className={styles.workspace}>
    <div className={styles.heading}>
      <div className="app-page-heading"><span className="app-eyebrow">A little surplus. A new possibility.</span><h1>Redistribution</h1><p>Give good food its next purpose.</p></div>
      <Button type="button" className={styles.createButton} onClick={() => setCreateOpen(true)} aria-haspopup="dialog" aria-controls="create-demo-offer"><Plus size={18} aria-hidden="true" />Create offer</Button>
    </div>

    <div className={styles.demoBanner}><span className={styles.demoBadge}><FlaskConical size={14} aria-hidden="true" />Demo data</span><p>Sample stock and locations. Predictions are not connected, and changes reset when you leave or reload.</p></div>

    <section aria-label="Demo offer summary" className={styles.summary}>
      <article className={styles.summaryCard}><div><span className={styles.summaryLabel}>Available offers</span><strong>{counts.available.toString().padStart(2, "0")}</strong><p>Ready for a new home</p></div><span className={styles.summaryIcon}><ArrowUpRight size={23} aria-hidden="true" /></span></article>
      <article className={styles.summaryCard}><div><span className={styles.summaryLabel}>Awaiting collection</span><strong>{counts.awaiting.toString().padStart(2, "0")}</strong><p>Reserved by demo recipients</p></div><span className={styles.summaryIcon} data-tone="amber"><Clock3 size={22} aria-hidden="true" /></span></article>
      <article className={styles.summaryCard}><div><span className={styles.summaryLabel}>Completed collections</span><strong>{counts.collected.toString().padStart(2, "0")}</strong><p>Sample handovers completed</p></div><span className={styles.summaryIcon} data-tone="blue"><CheckCheck size={23} aria-hidden="true" /></span></article>
    </section>

    <section className={styles.offersSection} aria-labelledby="offers-heading">
      <div className={styles.sectionHeading}><div><h2 id="offers-heading">Your offers <span>{offers.length}</span></h2><p>Products to share. Meals made with care.</p></div><span className={styles.scopeLabel}><MapPin size={14} aria-hidden="true" />All demo locations</span></div>
      <div className={styles.statusFilters} role="group" aria-label="Filter offers by status">
        {statusFilters.map((value) => <button type="button" key={value} aria-pressed={status === value} onClick={() => setStatus(value)}>{value === "all" ? "All offers" : statusLabels[value]}<span>{counts[value]}</span></button>)}
      </div>
      <div className={styles.toolbar}>
        <label className={styles.search}><Search size={18} aria-hidden="true" /><span className="sr-only">Search demo offers</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search food, location or recipient…" /></label>
        <div className={styles.filterControls}><SlidersHorizontal size={16} aria-hidden="true" /><label><span className="sr-only">Filter by food type</span><select value={kind} onChange={(event) => setKind(event.target.value as "all" | OfferKind)}><option value="all">All food types</option><option value="product">Products</option><option value="meal">Prepared meals</option></select></label><label><span className="sr-only">Filter by offer type</span><select value={mode} onChange={(event) => setMode(event.target.value as "all" | OfferMode)}><option value="all">All offer types</option><option value="donation">Donations</option><option value="sale">Discounted sales</option></select></label></div>
      </div>
      <div className={styles.resultsLine}><p role="status">Showing {filtered.length} of {offers.length} demo offers</p>{hasFilters && <button type="button" onClick={clearFilters}><X size={13} aria-hidden="true" />Clear filters</button>}</div>
      <div className={styles.announcement} role="status">{announcement && <><CircleCheck size={17} aria-hidden="true" /><span>{announcement}</span><button type="button" aria-label="Dismiss offer confirmation" onClick={() => setAnnouncement("")}><X size={16} aria-hidden="true" /></button></>}</div>

      {filtered.length ? <div className={styles.tableWrap}><table className={styles.table}>
        <caption className="sr-only">Demo redistribution offers with quantities, pricing, collection windows and status</caption>
        <thead><tr><th scope="col">Product or meal</th><th scope="col">Quantity</th><th scope="col">Offer</th><th scope="col">Collection</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Details</span></th></tr></thead>
        <tbody>{filtered.map((offer) => {
          const stock = demoStock.find((item) => item.id === offer.stockId)!;
          const FoodIcon = stock.kind === "meal" ? ChefHat : Package;
          return <tr key={offer.id}>
            <th scope="row"><div className={styles.foodCell}><span className={styles.itemIcon} data-kind={stock.kind}><FoodIcon size={21} strokeWidth={1.6} aria-hidden="true" /></span><div><strong>{stock.name}</strong><span>{stock.kind === "meal" ? `Prepared meal · ${stock.origin}` : "Product · Original packaging / produce"}</span></div></div></th>
            <td data-label="Quantity"><strong className={styles.quantity}>{formatQuantity(offer.quantity, stock.unit)}</strong><span className={styles.cellNote}>{stock.dateLabel}</span></td>
            <td data-label="Offer"><span className={styles.offerMode} data-mode={offer.mode}>{offer.mode === "donation" ? <HandHeart size={14} aria-hidden="true" /> : <ShoppingBag size={14} aria-hidden="true" />}{offer.mode === "donation" ? "Donation" : `${formatPrice(offer.pricePence)} / ${priceUnit(stock.unit)}`}</span><span className={styles.cellNote}>{offer.mode === "donation" ? "Free to collect" : "Discounted sale"}</span></td>
            <td data-label="Collection"><strong className={styles.collection}>{collectionLabel(offer)}</strong><span className={styles.cellNote}>{stock.location}</span></td>
            <td data-label="Status"><span className={styles.statusBadge} data-status={offer.status}><span />{statusLabels[offer.status]}</span>{offer.recipient && <span className={styles.cellNote}>{offer.recipient}</span>}</td>
            <td className={styles.viewCell}><button type="button" className={styles.viewButton} aria-label={`View ${stock.name} offer ${offer.id}`} aria-haspopup="dialog" aria-controls="demo-offer-details" onClick={() => setSelected(offer)}><span>View</span><ChevronRight size={16} aria-hidden="true" /></button></td>
          </tr>;
        })}</tbody>
      </table></div> : <div className={styles.empty}><Search size={28} strokeWidth={1.5} aria-hidden="true" /><h3>No offers match your filters</h3><p>Try a different search or clear your filters to see all sample offers.</p><Button type="button" variant="outline" onClick={clearFilters}>Clear filters</Button></div>}
      <div className={styles.listFooter}><span><Users size={15} aria-hidden="true" />For organisations and individuals</span><span><ArrowDownLeft size={15} aria-hidden="true" />Collection from the supplying location</span></div>
    </section>

    <Dialog id="create-demo-offer" title="Create a demo offer" className={styles.offerDialog} open={createOpen} onClose={() => setCreateOpen(false)}>{createOpen && <CreateOfferForm offers={offers} onCreate={createOffer} onCancel={() => setCreateOpen(false)} />}</Dialog>
    <Dialog id="demo-offer-details" title="Offer details" className={styles.offerDialog} open={selected !== null} onClose={() => setSelected(null)}>
      {selected && selectedStock && <div className={styles.details}>
        <span className={styles.demoBadge}><FlaskConical size={14} aria-hidden="true" />Demo offer · {selected.id}</span>
        <h3>{selectedStock.name}</h3><p>{selectedStock.origin} · {selectedStock.kind === "meal" ? "Prepared meal" : "Product"}</p>
        <dl className={styles.detailGrid}>
          <div><dt>Quantity</dt><dd>{formatQuantity(selected.quantity, selectedStock.unit)}</dd></div>
          <div><dt>Offer type</dt><dd>{selected.mode === "donation" ? "Donation · Free" : `${formatPrice(selected.pricePence)} per ${priceUnit(selectedStock.unit)}`}</dd></div>
          <div><dt>Available to</dt><dd>{audienceLabels[selected.audience]}</dd></div>
          <div><dt>Status</dt><dd>{statusLabels[selected.status]}</dd></div>
          <div><dt>Collection window</dt><dd>{collectionLabel(selected)} (demo)</dd></div>
          <div><dt>Collection location</dt><dd>{selectedStock.location}</dd></div>
          <div><dt>Date information</dt><dd>{selectedStock.dateLabel}</dd></div>
          <div><dt>Declared allergens</dt><dd>{selectedStock.allergens}</dd></div>
          <div className={styles.detailFull}><dt>Storage & handling</dt><dd>{selectedStock.storage}</dd></div>
          {selected.recipient && <div className={styles.detailFull}><dt>Demo recipient</dt><dd>{selected.recipient}</dd></div>}
          {selected.notes && <div className={styles.detailFull}><dt>Collection notes</dt><dd>{selected.notes}</dd></div>}
        </dl>
        <p className={styles.formNotice}><Check size={16} aria-hidden="true" /><span>Sample information only. This offer has no real reservation, payment or collection.</span></p>
        <div className={styles.formActions}><Button type="button" variant="outline" onClick={() => setSelected(null)}>Close details</Button></div>
      </div>}
    </Dialog>
  </div>;
}
