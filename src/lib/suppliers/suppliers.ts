import { InventoryError } from "@/lib/inventory/errors";
import { stockQuantity } from "@/lib/inventory/listing";
import { Decimal, normaliseName } from "@/lib/inventory/quantities";
import type { SupplierDraft, Unit } from "@/lib/inventory/types";
import { choice, object, parseSupplier, text, uuid } from "@/lib/inventory/validation";

const companyEndings = new Set(["ltd", "limited", "plc", "llp"]);
/** Names that differ only in case, spacing, punctuation or a company ending give the same key. */
export function similarKey(name: string) {
  const words = normaliseName(name).normalize("NFKD").replace(/[\p{M}'’]/gu, "").replace(/&/g, " and ").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const last = words.findLastIndex((word) => !companyEndings.has(word));
  return (last < 0 ? words : words.slice(0, last + 1)).join("") || normaliseName(name);
}

type KnownSupplier = { normalisedName: string; accountReference: string | null };
/** The same name, and the same account reference when the new details give one. */
const sameSupplier = (draft: Pick<SupplierDraft, "name" | "accountReference">, known: KnownSupplier) =>
  known.normalisedName === normaliseName(draft.name) && (!draft.accountReference || known.accountReference === draft.accountReference);
/** Set when the details belong to a supplier that was archived, and no one else uses them. */
export function archivedMatch<T extends KnownSupplier & { archivedAt: Date | null }>(draft: Pick<SupplierDraft, "name" | "accountReference">, known: T[]): T | null {
  const same = known.filter((supplier) => sameSupplier(draft, supplier));
  return same.length && same.every((supplier) => supplier.archivedAt) ? same[0] : null;
}
/** What a supplier's file says about who sent it, when that differs from the supplier chosen. */
export function fileMismatches(chosen: { name: string; accountReference: string | null }, file: { names: string[]; accounts: string[] }) {
  const account = chosen.accountReference, other = file.names.find((name) => similarKey(name) !== similarKey(chosen.name));
  const otherAccount = account ? file.accounts.find((value) => normaliseName(value) !== normaliseName(account)) : undefined;
  return [
    ...(other ? [`The file says “${other}”, but you chose ${chosen.name}. Check this is the right supplier.`] : []),
    ...(otherAccount ? [`The file’s account number is ${otherAccount}, but ${chosen.name}’s is ${account}. Check this is the right supplier.`] : []),
  ];
}
export const archivedMessage = (name: string) => `${name} is archived. A manager can restore it on the Suppliers page.`;

export type NewSupplier = { draft: SupplierDraft; confirmSimilar: boolean };
const contactFields = ["name", "accountReference", "email", "phone"] as const;
const contact = (v: Record<string, unknown>) => parseSupplier(Object.fromEntries(contactFields.map((key) => [key, v[key]])));
function confirmed(value: unknown) {
  if (value !== undefined && typeof value !== "boolean") throw new InventoryError(422, "Check the similar supplier answer.");
  return value === true;
}
export function parseNewSupplier(value: unknown): NewSupplier {
  const v = object(value, [...contactFields, "confirmSimilar"]);
  return { draft: contact(v), confirmSimilar: confirmed(v.confirmSimilar) };
}

export type SupplierUpdate = { expectedLocationId: string; expectedRevision: number } & (
  | { action: "EDIT"; draft: SupplierDraft; confirmSimilar: boolean }
  | { action: "ARCHIVE" }
  | { action: "RESTORE"; confirmSimilar: boolean }
);
export function parseSupplierUpdate(value: unknown): SupplierUpdate {
  const v = object(value, ["action", "expectedLocationId", "expectedRevision", "confirmSimilar", ...contactFields]);
  if (!Number.isSafeInteger(v.expectedRevision) || Number(v.expectedRevision) < 1) throw new InventoryError(422, "Reload this supplier before saving.");
  const base = { expectedLocationId: uuid(v.expectedLocationId, "restaurant"), expectedRevision: Number(v.expectedRevision) };
  const action = choice(v.action, ["EDIT", "ARCHIVE", "RESTORE"] as const, "what to save");
  if (action === "ARCHIVE") return { ...base, action };
  return action === "RESTORE" ? { ...base, action, confirmSimilar: confirmed(v.confirmSimilar) } : { ...base, action, draft: contact(v), confirmSimilar: confirmed(v.confirmSimilar) };
}

/** One report is saved whole or not at all, so it stays small enough for one transaction. */
export const MAX_CHANGED_PRODUCTS = 50;
export const MAX_CHANGE_DETAILS = 800;
export type ChangeReportInput = { expectedLocationId: string; requestKey: string; details: string; productIds: string[] };
export function parseChangeReport(value: unknown): ChangeReportInput {
  const v = object(value, ["expectedLocationId", "requestKey", "details", "productIds"]);
  const details = text(v.details, "what changed", MAX_CHANGE_DETAILS);
  if (!details || details.length < 3) throw new InventoryError(422, "Say what the supplier told you.", { details: "Say what the supplier told you." });
  if (!Array.isArray(v.productIds) || !v.productIds.length) throw new InventoryError(422, "Choose the products this affects.");
  if (v.productIds.length > MAX_CHANGED_PRODUCTS) throw new InventoryError(422, `Choose up to ${MAX_CHANGED_PRODUCTS} products at a time.`);
  const productIds = v.productIds.map((id) => uuid(id, "product").toLowerCase());
  if (new Set(productIds).size !== productIds.length) throw new InventoryError(422, "Each product can only be listed once.");
  return { expectedLocationId: uuid(v.expectedLocationId, "restaurant"), requestKey: uuid(v.requestKey, "request"), details, productIds: productIds.sort() };
}
/** The reason shown wherever the held food appears. Fits a check's evidence whatever the name's length. */
export const holdReason = (supplier: string, details: string) => `${supplier} reported: ${details}`;

export const supplierViews = ["active", "archived"] as const;
export type SupplierView = typeof supplierViews[number];
export type SupplierSearch = { q: string; view: SupplierView; page: number };
export const SUPPLIER_PAGE_SIZE = 25;
export const DELIVERY_PAGE_SIZE = 10;
/** How far back problems and value are counted. */
export const RECENT_DAYS = 90;
type Params = Record<string, string | string[] | undefined>;
const first = (params: Params, key: string) => { const value = params[key]; return Array.isArray(value) ? value[0] ?? "" : value ?? ""; };
export const pageNumber = (params: Params) => { const page = first(params, "page"); return /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1; };
export function supplierSearch(params: Params): SupplierSearch {
  return { q: first(params, "q").trim().slice(0, 150), view: supplierViews.find((view) => view === first(params, "view")) ?? "active", page: pageNumber(params) };
}
export function supplierHref(search: SupplierSearch, changes: Partial<SupplierSearch> = {}) {
  const next = { ...search, page: 1, ...changes }, params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.view !== "active") params.set("view", next.view);
  if (next.page > 1) params.set("page", String(next.page));
  return `/suppliers${params.size ? `?${params}` : ""}`;
}
export const supplierPageHref = (id: string, page = 1) => `/suppliers/${id}${page > 1 ? `?page=${page}` : ""}`;

export type SupplierContact = SupplierDraft & { id: string; revision: number; archived: boolean };
export type SupplierRow = SupplierContact & { lastDeliveryAt: string | null; deliveries: number; problems: number };
export type SupplierListing = { items: SupplierRow[]; search: SupplierSearch; counts: Record<SupplierView, number>; total: number; pages: number; locationId: string; locationName: string; timeZone: string };

/** What was recorded about one delivered product. Facts only: nothing here scores a supplier. */
export type DeliveredItem = {
  id: string; product: string; unit: Unit; received: string; rejected: string; quarantined: string;
  batchNumber: string | null; dateType: "USE_BY" | "BEST_BEFORE" | "NOT_APPLICABLE" | "UNKNOWN"; printedDate: string | null;
  reason: string | null; batchReason: string | null; dateReason: string | null;
};
type ProblemFacts = Pick<DeliveredItem, "rejected" | "quarantined" | "batchNumber" | "dateType" | "printedDate">;
/** Kept in step with `problemItem` in service.ts, which counts the same things in SQL. */
export const itemProblems = (item: ProblemFacts) => ({
  rejected: new Decimal(item.rejected).gt(0), quarantined: new Decimal(item.quarantined).gt(0),
  batch: item.batchNumber === null, date: item.printedDate === null && item.dateType !== "NOT_APPLICABLE",
});
export function problemLines(item: DeliveredItem): { text: string; reason: string | null }[] {
  const has = itemProblems(item);
  return [
    has.rejected && { text: `${stockQuantity(item.rejected, item.unit)} rejected`, reason: item.reason },
    has.quarantined && { text: `${stockQuantity(item.quarantined, item.unit)} quarantined on arrival`, reason: has.rejected ? null : item.reason },
    has.batch && { text: "No batch number", reason: item.batchReason },
    has.date && { text: "No readable date", reason: item.dateReason },
  ].filter((line) => line !== false);
}

export type SupplierDelivery = { id: string; receivedAt: string; expectedAt: string | null; invoice: string | null; notes: string | null; items: DeliveredItem[] };
export type SuppliedProduct = { id: string; name: string; brand: string | null; check: "VERIFIED" | "ON_HOLD" | null };
export type SupplierDetails = {
  supplier: SupplierContact; locationId: string; locationName: string; timeZone: string;
  recent: { deliveries: number; items: number; problems: number; rejected: number; quarantined: number; batch: number; date: number; values: { currency: string; total: string }[]; unpriced: number };
  deliveries: SupplierDelivery[]; page: number; pages: number; total: number;
  /** Products this supplier delivered to this restaurant. */
  products: SuppliedProduct[]; moreProducts: boolean;
  reports: { id: string; details: string; recordedAt: string; products: string[] }[];
};
