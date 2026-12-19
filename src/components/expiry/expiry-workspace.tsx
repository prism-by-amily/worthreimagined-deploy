import Link from "next/link";
import { ArrowUpRight, CalendarClock, ChevronLeft, ChevronRight, Clock3, Info, MapPin, Package, Search, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { inventoryHref, stockDate, stockQuantity } from "@/lib/inventory/listing";
import { EXPIRY_PAGE_SIZE, expiryHref, expiryViews, printedDateStatus, type ExpiryListing } from "@/lib/expiry/presentation";
import { ExpiryRefresh } from "./expiry-refresh";
import { ExpiryActionButton } from "./expiry-action-button";
import { StockActionSummary } from "./stock-action-summary";
import styles from "./expiry.module.css";

export function ExpiryWorkspace({ listing, give = null }: { listing: ExpiryListing; give?: string | null }) {
  const { counts, search, items, asOf, timeZone } = listing;
  const attention = counts.expired + counts.review + counts.unknown;
  const hasFilters = Boolean(search.q || search.dateType !== "all" || search.view !== "all");
  const updated = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone, timeZoneName: "short" }).format(new Date(asOf));

  return <div className={styles.workspace}>
    <div className={styles.heading}>
      <div className="app-page-heading"><span className="app-eyebrow">See what needs your attention.</span><h1>Expiry Management</h1><p>Printed dates, organised for your next stock check.</p></div>
      <ExpiryRefresh asOf={asOf} refreshAt={listing.refreshAt} />
    </div>
    <div className={styles.scope}><span><MapPin size={14} aria-hidden="true" />{listing.locationName}</span><span>Updated {updated}</span></div>

    <section className={styles.summary} aria-label="Expiry summary for the current search and date type">
      <Link href={expiryHref(search, { view: "today" })} className={styles.summaryCard}>
        <div><span className={styles.summaryLabel}>Due today</span><strong>{counts.today}</strong><p>Batches reaching their printed date</p></div><span className={styles.summaryIcon}><Clock3 size={23} aria-hidden="true" /></span>
      </Link>
      <Link href={expiryHref(search, { view: "ten-days" })} className={styles.summaryCard}>
        <div><span className={styles.summaryLabel}>Next 10 days</span><strong>{counts["ten-days"]}</strong><p>Including today · time to plan ahead</p></div><span className={styles.summaryIcon} data-tone="green"><CalendarClock size={23} aria-hidden="true" /></span>
      </Link>
      <div className={styles.summaryCard} data-attention={attention > 0}>
        <div><span className={styles.summaryLabel}>Checks needed</span><strong>{attention}</strong><p><Link href={expiryHref(search, { view: "expired" })}>{counts.expired} past use-by</Link><span aria-hidden="true"> · </span><Link href={expiryHref(search, { view: "review" })}>{counts.review} quality</Link><span aria-hidden="true"> · </span><Link href={expiryHref(search, { view: "unknown" })}>{counts.unknown} missing dates</Link></p></div><span className={styles.summaryIcon} data-tone="red"><ShieldAlert size={23} aria-hidden="true" /></span>
      </div>
    </section>

    <div className={styles.notice}><Info size={16} aria-hidden="true" /><p>These are printed dates and recorded quantities. Confirm what is on the shelf, and check opening labels separately. Held stock remains unavailable for use.</p></div>
    {!listing.actionsAvailable && <p className={styles.actionUnavailable} role="status">Manager action plans are not available in this environment yet. Stock dates remain available.</p>}

    <section aria-labelledby="expiry-stock-heading">
      <div className={styles.sectionHeading}><div><h2 id="expiry-stock-heading">Stock to check <span>{counts.all}</span></h2><p>Earliest printed dates first. Missing dates appear first.</p></div><span className={styles.countHint}>Counts are batches</span></div>
      <nav className={styles.tabs} aria-label="Filter stock by printed expiry date">
        {expiryViews.map(({ value, label }) => <Link key={value} href={expiryHref(search, { view: value })} aria-current={search.view === value ? "page" : undefined}>{label}<span>{counts[value]}</span></Link>)}
      </nav>

      <form key={`${search.q}-${search.dateType}-${search.view}`} action="/expiry-management" method="get" className={styles.toolbar} role="search" aria-label="Search expiry stock">
        {search.view !== "all" && <input type="hidden" name="view" value={search.view} />}
        <label className={styles.search}><Search size={17} aria-hidden="true" /><span className="sr-only">Search products, batches or suppliers</span><input type="search" name="q" defaultValue={search.q} maxLength={150} placeholder="Search products, batches or suppliers…" /></label>
        <label className={styles.dateFilter}><span className="sr-only">Printed date type</span><select name="dateType" defaultValue={search.dateType}><option value="all">All date types</option><option value="use-by">Use-by</option><option value="best-before">Best-before</option></select></label>
        <Button type="submit" variant="outline">Apply filters</Button>
      </form>
      <div className={styles.results}><p role="status">{listing.total ? `Showing ${(search.page - 1) * EXPIRY_PAGE_SIZE + 1}–${Math.min(search.page * EXPIRY_PAGE_SIZE, listing.total)} of ${listing.total} batches` : "0 matching batches"}{search.q || search.dateType !== "all" ? " · Summary follows your search and date type" : ""}</p>{hasFilters && <Link href="/expiry-management">Clear filters</Link>}</div>

      {items.length ? <div className={styles.tableWrap}><table className={styles.table}>
        <caption className="sr-only">Registered stock with printed dates, recorded remaining quantities and storage locations</caption>
        <thead><tr><th scope="col">Product & batch</th><th scope="col">Printed date</th><th scope="col">Recorded stock</th><th scope="col">Storage</th><th scope="col">Attention & action</th><th scope="col"><span className="sr-only">Inventory details</span></th></tr></thead>
        <tbody>{items.map((item) => {
          const status = printedDateStatus(item.dateType, item.printedExpiryDate, asOf, timeZone);
          return <tr key={item.id}>
            <th scope="row"><div className={styles.product}><span className={styles.productIcon}><Package size={20} strokeWidth={1.5} aria-hidden="true" /></span><div><strong>{item.name}</strong><span>{[item.brand, item.supplier].filter(Boolean).join(" · ")}</span><span className={styles.batch}>Batch {item.manufacturerBatchNumber ?? item.code}</span>{item.action && <div className={styles.productPlan}><StockActionSummary plan={item.action} timeZone={timeZone} unit={item.unit} /></div>}</div></div></th>
            <td data-label="Printed date"><strong>{item.dateType === "NOT_APPLICABLE" ? "Not applicable" : stockDate(item.printedExpiryDate, timeZone)}</strong><span className={styles.note}>{item.dateType === "USE_BY" ? "Use-by · Safety date" : item.dateType === "BEST_BEFORE" ? "Best-before · Quality date" : item.dateType === "UNKNOWN" ? "Date type unverified" : "Confirmed at registration"}</span></td>
            <td data-label="Recorded stock"><strong>{stockQuantity(item.remaining, item.unit)}</strong><span className={styles.note}>{item.containers !== null ? `${item.containers} ${item.containers === 1 ? "container" : "containers"} recorded` : "Bulk stock"}{item.estimated ? " · Estimated" : ""}</span>{item.held !== "0" && <span className={styles.held}>{stockQuantity(item.held, item.unit)} held</span>}</td>
            <td data-label="Storage"><span className={styles.storage}>{item.storage.join(" · ")}</span></td>
            <td data-label="Attention & action"><span className={styles.badge} data-tone={status.tone}>{status.label}</span>{item.hasOpenedContainers && <span className={styles.opening}>Opened containers · Check opening labels</span>}{status.tone === "expired" && <span className={styles.note}>Segregate and follow disposal procedure</span>}{status.tone === "review" && <span className={styles.note}>Quality assessment needed</span>}{status.tone === "unknown" && item.missingDateReason && <span className={styles.note}>{item.missingDateReason}</span>}<ExpiryActionButton item={item} locationId={listing.locationId} timeZone={timeZone} canManage={listing.canManage} available={listing.actionsAvailable} give={item.code === search.q ? give : null} /></td>
            <td className={styles.detailCell}><Link href={inventoryHref({ q: item.code, filter: "all", page: 1 })} aria-label={`View inventory details for ${item.name}, batch ${item.manufacturerBatchNumber ?? item.code}`}><ArrowUpRight size={17} aria-hidden="true" /></Link></td>
          </tr>;
        })}</tbody>
      </table></div> : <div className={styles.empty}><CalendarClock size={30} strokeWidth={1.5} aria-hidden="true" /><h3>{hasFilters ? "No stock matches this view" : "No remaining stock recorded"}</h3><p>{hasFilters ? "Try another date group, change your search or clear the filters." : "Stock with recorded remaining quantities will appear here after registration."}</p><Link href={hasFilters ? "/expiry-management" : "/inventory"}>{hasFilters ? "View all stock" : "Open inventory"}<ArrowUpRight size={14} aria-hidden="true" /></Link></div>}

      {listing.pages > 1 && <nav className={styles.pagination} aria-label="Expiry stock pages"><span>Page {search.page} of {listing.pages}</span><div>{search.page > 1 ? <Link href={expiryHref(search, { page: search.page - 1 })}><ChevronLeft size={14} aria-hidden="true" />Previous</Link> : <span aria-disabled="true"><ChevronLeft size={14} aria-hidden="true" />Previous</span>}{search.page < listing.pages ? <Link href={expiryHref(search, { page: search.page + 1 })}>Next<ChevronRight size={14} aria-hidden="true" /></Link> : <span aria-disabled="true">Next<ChevronRight size={14} aria-hidden="true" /></span>}</div></nav>}
    </section>
  </div>;
}
