import { Temporal } from "@js-temporal/polyfill";
import { Decimal } from "@/lib/inventory/quantities";
import { InventoryError } from "@/lib/inventory/errors";
import { uuid } from "@/lib/inventory/validation";
import { printedDateStatus } from "@/lib/expiry/presentation";
import type { ActionView } from "@/lib/expiry/actions";
import type { Unit } from "@/lib/inventory/types";
import type { CollectionAddress } from "@/lib/accounts/input";
import { allergenBlock, type BatchAllergens } from "@/lib/allergens/allergens";

export const offerStatuses = { PLANNED: "Planned", AVAILABLE: "Available", NEEDS_REVIEW: "Needs review", EXPIRED: "Expired", CANCELLED: "Cancelled", DELETED: "Deleted" } as const;
export const audienceLabels = { EVERYONE: "Everyone", CHARITIES: "Charities only", INDIVIDUALS: "Individuals only" } as const;
export type OfferStatus = keyof typeof offerStatuses;
export type OfferMode = "DONATION" | "SALE";
export type OfferAudience = keyof typeof audienceLabels;
export type OfferInput = { expectedLocationId: string; planId: string; expectedRevision: number; requestKey: string; quantity: string; mode: OfferMode; audience: OfferAudience; priceMinor: number; collectionStart: string; collectionEnd: string; notes: string };
export type PlannedStock = {
  plan: ActionView; batchId: string; productId: string; batchCode: string; batchLabel: string; name: string; brand: string | null;
  unit: Unit; quantityPerContainer: string | null; available: string; eligible: string; allocated: string;
  dateType: "USE_BY" | "BEST_BEFORE" | "UNKNOWN" | "NOT_APPLICABLE"; printedDate: string | null; printedDeadlineAt: string | null;
  allergens: BatchAllergens; storage: string; blocked: string | null;
};
export type OfferView = { id: string; source: "plan" | "offer"; status: OfferStatus; stock: PlannedStock; quantity: string; mode: OfferMode | null; audience: OfferAudience | null; priceMinor: number; currency: string; collectionStart: string | null; collectionEnd: string | null; notes: string };
export type OfferSearch = { q: string; status: "all" | OfferStatus; mode: "all" | OfferMode; page: number };
export type OfferCounts = Record<OfferStatus, number>;
/** `counts` follows the search box and offer type, like the list. */
/** `address` is null until a manager adds one; offers stay hidden from recipients until then. */
export type OfferListing = { items: OfferView[]; search: OfferSearch; total: number; pages: number; counts: OfferCounts; locationId: string; locationName: string; address: CollectionAddress | null; timeZone: string; currency: string; canManage: boolean; asOf: string };
export type CandidateListing = { items: PlannedStock[]; page: number; pages: number; total: number; locationId: string; timeZone: string; currency: string };
export function offerSearch(params: Record<string, string | string[] | undefined>): OfferSearch {
  const first = (key: string) => { const value = params[key]; return Array.isArray(value) ? value[0] ?? "" : value ?? ""; };
  return { q: first("q").trim().slice(0, 150), status: Object.hasOwn(offerStatuses, first("status")) ? first("status") as OfferStatus : "all", mode: ["DONATION", "SALE"].includes(first("mode")) ? first("mode") as OfferMode : "all", page: /^[1-9]\d{0,5}$/.test(first("page")) ? Number(first("page")) : 1 };
}
export function offerHref(search: OfferSearch, changes: Partial<OfferSearch> = {}) {
  const next = { ...search, page: 1, ...changes };
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.status !== "all") params.set("status", next.status);
  if (next.mode !== "all") params.set("mode", next.mode);
  if (next.page > 1) params.set("page", String(next.page));
  return `/redistribution${params.size ? `?${params}` : ""}`;
}
export const OFFER_PAGE_SIZE = 25;
/** The order of the list. What needs a person comes first. */
export const offerGroups = ["NEEDS_REVIEW", "PLANNED", "AVAILABLE", "EXPIRED", "CANCELLED", "DELETED"] as const satisfies readonly OfferStatus[];
/** Deleted offers are only counted under Deleted. */
export const liveTotal = (counts: OfferCounts) => offerGroups.reduce((sum, status) => status === "DELETED" ? sum : sum + counts[status], 0);

/** A collection window in the restaurant's time zone, as a day and a time. */
export function collectionWindow(start: string, end: string, timeZone: string): { day: string; time: string } {
  const show = (value: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone, ...options }).format(new Date(value));
  const day = (value: string) => show(value, { weekday: "short", day: "numeric", month: "short" }), time = (value: string) => show(value, { hour: "2-digit", minute: "2-digit" });
  return { day: day(start), time: day(start) === day(end) ? `${time(start)} to ${time(end)}` : `${time(start)} to ${day(end)}, ${time(end)}` };
}
export function offerUnit(unit: Unit) { return unit === "ML" || unit === "L" ? { label: "l", factor: unit === "ML" ? 1000 : 1 } : unit === "G" || unit === "KG" ? { label: "kg", factor: unit === "G" ? 1000 : 1 } : { label: "piece", factor: 1 }; }
export function parseOfferInput(value: unknown): OfferInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new InventoryError(422, "Enter an offer.");
  const v = value as Record<string, unknown>;
  const keys = ["expectedLocationId", "planId", "expectedRevision", "requestKey", "quantity", "mode", "audience", "priceMinor", "collectionStart", "collectionEnd", "notes"];
  if (Object.keys(v).some((key) => !keys.includes(key))) throw new InventoryError(422, "Unexpected offer fields.");
  if (!Number.isSafeInteger(v.expectedRevision) || Number(v.expectedRevision) < 1) throw new InventoryError(422, "Reload the redistribution plan.");
  if (v.mode !== "DONATION" && v.mode !== "SALE" || !Object.hasOwn(audienceLabels, String(v.audience))) throw new InventoryError(422, "Choose a valid offer type and audience.");
  if (typeof v.quantity !== "string" || !/^\d+(?:\.\d{1,6})?$/.test(v.quantity) || !new Decimal(v.quantity).gt(0) || new Decimal(v.quantity).gte("100000000000000")) throw new InventoryError(422, "Enter a positive quantity with at most six decimal places.");
  if (!Number.isSafeInteger(v.priceMinor) || Number(v.priceMinor) < (v.mode === "SALE" ? 1 : 0) || Number(v.priceMinor) > 1000000 || v.mode === "DONATION" && v.priceMinor !== 0) throw new InventoryError(422, "Enter a valid price, up to 10,000 per unit. Donations must be free.");
  if (typeof v.notes !== "string" || v.notes.length > 1000) throw new InventoryError(422, "Keep collection notes within 1,000 characters.");
  let collectionStart: string; let collectionEnd: string;
  try { collectionStart = Temporal.Instant.from(String(v.collectionStart)).toString(); collectionEnd = Temporal.Instant.from(String(v.collectionEnd)).toString(); } catch { throw new InventoryError(422, "Enter a valid collection window."); }
  return { expectedLocationId: uuid(v.expectedLocationId, "restaurant"), planId: uuid(v.planId, "plan"), requestKey: uuid(v.requestKey, "request"), expectedRevision: Number(v.expectedRevision), quantity: new Decimal(v.quantity).toFixed(), mode: v.mode as OfferMode, audience: v.audience as OfferAudience, priceMinor: Number(v.priceMinor), collectionStart, collectionEnd, notes: v.notes.trim() };
}
export function offerBlock(stock: Pick<PlannedStock, "plan" | "available" | "dateType" | "printedDate" | "printedDeadlineAt" | "allergens">, now: string, timeZone: string): string | null {
  if (stock.plan.kind !== "REDISTRIBUTE" || !["PLANNED", "IN_PROGRESS"].includes(stock.plan.status)) return "This redistribution plan is no longer active.";
  if (Date.parse(stock.plan.dueAt) <= Date.parse(now)) return "The plan deadline has passed. Update the plan before creating an offer.";
  const date = printedDateStatus(stock.dateType, stock.printedDate, now, timeZone);
  if (["expired", "review", "unknown"].includes(date.tone)) return "The printed date needs review before this stock can be offered.";
  if (stock.printedDeadlineAt && Date.parse(stock.printedDeadlineAt) <= Date.parse(now)) return "The printed date has passed.";
  if (!new Decimal(stock.available).gt(0)) return "No unallocated, accepted unopened stock remains for this plan.";
  return allergenBlock(stock.allergens);
}
export function validateOffer(input: OfferInput, stock: PlannedStock, now: string, timeZone: string, restoring = false) {
  if (input.expectedRevision !== stock.plan.revision) throw new InventoryError(409, "This plan changed. Reload the available stock.");
  const blocked = offerBlock(stock, now, timeZone);
  if (blocked) throw new InventoryError(409, blocked);
  if (new Decimal(input.quantity).gt(stock.available)) throw new InventoryError(409, "The quantity exceeds unallocated stock in this plan. Reload and try again.");
  if (stock.unit === "EACH" && !new Decimal(input.quantity).isInteger() || stock.quantityPerContainer && !new Decimal(input.quantity).mod(stock.quantityPerContainer).isZero()) throw new InventoryError(422, "Offer whole unopened containers or whole pieces.");
  const start = Date.parse(input.collectionStart); const end = Date.parse(input.collectionEnd);
  if (end <= start || end <= Date.parse(now) || !restoring && start <= Date.parse(now)) throw new InventoryError(422, restoring ? "The collection window has ended. Create a new offer with a future collection window." : "Collection must start in the future and end after it starts.");
  if (end > Date.parse(stock.plan.dueAt) || stock.printedDeadlineAt && end >= Date.parse(stock.printedDeadlineAt)) throw new InventoryError(422, "Finish collection by the plan deadline and before the printed date ends.");
}
