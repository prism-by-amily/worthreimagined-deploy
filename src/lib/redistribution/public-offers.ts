import type { AllergenLabel } from "@/lib/allergens/allergens";
import { Decimal } from "@/lib/inventory/quantities";
import type { RecipientType } from "@/lib/accounts/input";
import type { Unit } from "@/lib/inventory/types";
import { offerUnit } from "./offers";

export type PublicOffer = {
  id: string; name: string; brand: string | null;
  quantity: string; unit: Unit; quantityPerContainer: string | null;
  mode: "DONATION" | "SALE"; priceMinor: number; currency: string;
  collectionStart: string; collectionEnd: string; notes: string;
  dateType: "USE_BY" | "BEST_BEFORE" | "UNKNOWN" | "NOT_APPLICABLE"; printedDate: string | null;
  /** From the label a manager matched to this food. Offers without one are never listed. */
  allergens: AllergenLabel; storage: string | null;
  restaurant: { name: string; timeZone: string; addressLine1: string; addressLine2: string | null; town: string; postcode: string; collectionPhone: string | null };
};
export type PublicOfferSearch = { q: string; mode: "all" | "DONATION" | "SALE"; page: number };
export type PublicOfferListing = { items: PublicOffer[]; total: number; pages: number; search: PublicOfferSearch; asOf: string };
export const PUBLIC_PAGE_SIZE = 24;

/** Offers marked "Everyone" plus the ones for this kind of recipient. */
export function audiencesFor(recipientType: RecipientType): readonly string[] {
  return recipientType === "CHARITY" ? ["EVERYONE", "CHARITIES"] : ["EVERYONE", "INDIVIDUALS"];
}

export function publicOfferSearch(params: Record<string, string | string[] | undefined>): PublicOfferSearch {
  const first = (key: string) => { const value = params[key]; return Array.isArray(value) ? value[0] ?? "" : value ?? ""; };
  const mode = first("mode");
  return { q: first("q").trim().slice(0, 100), mode: mode === "DONATION" || mode === "SALE" ? mode : "all", page: /^[1-9]\d{0,4}$/.test(first("page")) ? Number(first("page")) : 1 };
}
export function publicOfferHref(search: PublicOfferSearch, changes: Partial<PublicOfferSearch> = {}) {
  const next = { ...search, page: 1, ...changes };
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.mode !== "all") params.set("mode", next.mode);
  if (next.page > 1) params.set("page", String(next.page));
  return `/offers${params.size ? `?${params}` : ""}`;
}

/** "6 × 1 l" for whole containers, otherwise "2.5 kg" or "12 pieces". */
export function offerAmount(offer: Pick<PublicOffer, "quantity" | "unit" | "quantityPerContainer">): string {
  const unit = offerUnit(offer.unit);
  const show = (value: InstanceType<typeof Decimal>) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: 3 }).format(value.div(unit.factor).toNumber());
  const quantity = new Decimal(offer.quantity);
  if (offer.quantityPerContainer && new Decimal(offer.quantityPerContainer).gt(0)) {
    const size = new Decimal(offer.quantityPerContainer);
    return `${quantity.div(size).toFixed(0)} × ${show(size)} ${unit.label}`;
  }
  if (unit.label === "piece") return `${show(quantity)} ${quantity.eq(1) ? "piece" : "pieces"}`;
  return `${show(quantity)} ${unit.label}`;
}

/** Sale prices are set per kg, litre or piece, the same terms the restaurant sees. */
export function offerPrice(offer: Pick<PublicOffer, "mode" | "priceMinor" | "currency" | "unit">): string {
  if (offer.mode === "DONATION") return "Free";
  return `${new Intl.NumberFormat("en-GB", { style: "currency", currency: offer.currency }).format(offer.priceMinor / 100)} per ${offerUnit(offer.unit).label}`;
}

/** Use-by is a safety date, best-before a quality date: never present one as the other. */
export function offerDate(offer: Pick<PublicOffer, "dateType" | "printedDate">): string {
  if (offer.dateType === "NOT_APPLICABLE") return "No printed date";
  if (offer.dateType === "UNKNOWN" || !offer.printedDate) return "Date not verified";
  // A printed date is a calendar date, not an instant: format it without shifting time zones.
  const date = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }).format(new Date(`${offer.printedDate.slice(0, 10)}T00:00:00Z`));
  return `${offer.dateType === "USE_BY" ? "Use by" : "Best before"} ${date}`;
}

export function mapsHref(restaurant: Pick<PublicOffer["restaurant"], "addressLine1" | "town" | "postcode">) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${restaurant.addressLine1}, ${restaurant.town} ${restaurant.postcode}`)}`;
}
