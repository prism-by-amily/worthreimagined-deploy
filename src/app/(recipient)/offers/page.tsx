import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { CalendarClock, MapPin, Phone, Search, ShieldAlert, Snowflake } from "lucide-react";
import { accountState } from "@/lib/accounts/profile";
import { collectionWindow } from "@/lib/redistribution/offers";
import { listPublicOffers } from "@/lib/redistribution/public";
import { mapsHref, offerAmount, offerDate, offerPrice, publicOfferHref, publicOfferSearch } from "@/lib/redistribution/public-offers";
import { AllergenLine } from "@/components/allergens/allergen-line";
import { RescueRush } from "@/components/offers/rescue-rush";
import styles from "@/components/offers/offers.module.css";

export const metadata: Metadata = { title: "Available food" };

export default async function OffersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { profile, home } = await accountState();
  if (profile?.kind !== "RECIPIENT" || !profile.recipientType) redirect(home);
  const listing = await listPublicOffers(profile.recipientType, publicOfferSearch(await searchParams));
  const { search } = listing;
  const filtered = Boolean(search.q || search.mode !== "all");
  return <>
    <div className={styles.heading}>
      <h1>Available food</h1>
      <p>Surplus food local restaurants are giving away or selling cheaply{profile.recipientType === "CHARITY" ? ", including offers just for charities" : ""}.</p>
    </div>

    <form className={styles.search} role="search" action="/offers">
      <label><span className="sr-only">Search food or place</span><Search size={17} aria-hidden="true" /><input name="q" defaultValue={search.q} placeholder="Search food, restaurant, town or postcode" maxLength={100} /></label>
      <label><span className="sr-only">Price</span><select name="mode" defaultValue={search.mode}><option value="all">Free and paid</option><option value="DONATION">Free only</option><option value="SALE">Paid only</option></select></label>
      <button type="submit">Search</button>
    </form>

    <p className={styles.notice} role="note">Offers aren’t reserved. Go during the collection window; the food may already have been collected when you arrive. Check the date and allergens before you eat anything.</p>

    {listing.items.length === 0
      ? <section className={styles.empty}><h2>{filtered ? "No food matches your search" : "There’s nothing to see right now"}</h2><p>{filtered ? <>Try another search, or <Link href="/offers">see everything</Link>.</> : "No restaurant has food on offer, so check back later today. Would you like to play a game while you wait?"}</p></section>
      : <ul className={styles.list} role="list" aria-label={`${listing.total} ${listing.total === 1 ? "offer" : "offers"}`}>
        {listing.items.map((offer) => {
          const window = collectionWindow(offer.collectionStart, offer.collectionEnd, offer.restaurant.timeZone);
          const open = Date.parse(offer.collectionStart) <= Date.parse(listing.asOf);
          return <li key={offer.id} className={styles.card}>
            <div className={styles.cardTop}>
              <div><h2>{offer.name}</h2>{offer.brand && <p className={styles.brand}>{offer.brand}</p>}</div>
              <span className={styles.price} data-free={offer.mode === "DONATION"}>{offerPrice(offer)}</span>
            </div>
            <p className={styles.amount}>{offerAmount(offer)}</p>
            <dl className={styles.facts}>
              <div><dt><CalendarClock size={15} aria-hidden="true" />Collect</dt><dd><strong>{window.day}</strong>, {window.time}{open && <span className={styles.open}>Open now</span>}</dd></div>
              <div><dt><MapPin size={15} aria-hidden="true" />Where</dt><dd><strong>{offer.restaurant.name}</strong><br />{offer.restaurant.addressLine1}{offer.restaurant.addressLine2 ? `, ${offer.restaurant.addressLine2}` : ""}, {offer.restaurant.town} {offer.restaurant.postcode}<br /><a href={mapsHref(offer.restaurant)} target="_blank" rel="noopener noreferrer">Open in Maps</a></dd></div>
              {offer.restaurant.collectionPhone && <div><dt><Phone size={15} aria-hidden="true" />Phone</dt><dd><a href={`tel:${offer.restaurant.collectionPhone.replace(/[^\d+]/g, "")}`}>{offer.restaurant.collectionPhone}</a></dd></div>}
              <div><dt><ShieldAlert size={15} aria-hidden="true" />Safety</dt><dd>{offerDate(offer)}<br /><AllergenLine label={offer.allergens} /></dd></div>
              {offer.storage && <div><dt><Snowflake size={15} aria-hidden="true" />Storage</dt><dd>{offer.storage}</dd></div>}
            </dl>
            {offer.notes && <p className={styles.notes}>{offer.notes}</p>}
          </li>;
        })}
      </ul>}

    {listing.pages > 1 && <nav className={styles.pages} aria-label="Pages">
      {search.page > 1 ? <Link href={publicOfferHref(search, { page: search.page - 1 })}>Previous</Link> : <span />}
      <span>Page {search.page} of {listing.pages}</span>
      {search.page < listing.pages ? <Link href={publicOfferHref(search, { page: search.page + 1 })}>Next</Link> : <span />}
    </nav>}

    {/* Real food comes first, and a search is never interrupted. */}
    {!filtered && <RescueRush />}
  </>;
}
