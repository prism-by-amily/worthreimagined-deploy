import { Decimal } from "./quantities";
import { formatMoney } from "@/lib/dashboard/format";
import type { ProductDraft, Unit } from "./types";
import type { ActionView } from "@/lib/expiry/actions";
import type { BatchAllergens } from "@/lib/allergens/allergens";

export const inventoryFilters = [
  { value: "all", label: "All batches" },
  { value: "accepted", label: "Accepted stock" },
  { value: "quarantined", label: "Quarantined stock" },
  { value: "rejected", label: "Rejected deliveries" },
] as const;
export type InventoryFilter = typeof inventoryFilters[number]["value"];
export type InventorySearch = { q: string; filter: InventoryFilter; page: number };
export const INVENTORY_PAGE_SIZE = 25;

export function inventorySearch(params: Record<string, string | string[] | undefined>): InventorySearch {
  const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] ?? "" : value ?? "";
  const filter = first(params.filter);
  const page = first(params.page);
  return {
    q: first(params.q).trim().slice(0, 150),
    filter: inventoryFilters.some((item) => item.value === filter) ? filter as InventoryFilter : "all",
    page: /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1,
  };
}

export function inventoryHref(search: InventorySearch, page = 1): string {
  const params = new URLSearchParams();
  if (search.q) params.set("q", search.q);
  if (search.filter !== "all") params.set("filter", search.filter);
  if (page > 1) params.set("page", String(page));
  return `/inventory${params.size ? `?${params}` : ""}`;
}

export function stockQuantity(value: string, unit: Unit): string {
  const amount = new Decimal(value);
  const scale = (unit === "G" || unit === "ML") && amount.gte(1000);
  const formatted = (scale ? amount.div(1000) : amount).toFixed();
  const [whole, fraction] = formatted.split(".");
  const number = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (fraction ? `.${fraction}` : "");
  const label = unit === "EACH" ? amount.eq(1) ? "piece" : "pieces" : scale ? unit === "G" ? "kg" : "l" : unit.toLowerCase();
  return `${number} ${label}`;
}

export function stockMoney(value: string | null, currency: string): string {
  if (value === null) return "Not recorded";
  return formatMoney({ minorUnits: new Decimal(value).mul(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0), currency });
}

export function stockDate(value: string | null, timeZone: string, withTime = false): string {
  if (!value) return "Not recorded";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric", month: "short", year: "numeric",
    // Printed dates are calendar dates, independent of the viewer's timezone.
    timeZone: withTime ? timeZone : "UTC",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } as const : {}),
  }).format(new Date(value));
}

export function recordedProduct(value: unknown): Partial<ProductDraft> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const source = value as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const key of ["name", "brand", "barcode", "packagingType", "storageInstructions", "manufacturerOpeningInstructions", "openingLifeHours", "openingRuleVerification", "afterOpeningStorageType", "afterOpeningStorageInstructions", "openingRuleEvidence", "safetyEvidence", "allergenVerification", "storageType"] as const) {
    if (typeof source[key] === "string") result[key] = source[key];
  }
  if (Array.isArray(source.allergens) && source.allergens.every((item) => typeof item === "string")) result.allergens = source.allergens;
  return result as Partial<ProductDraft>;
}

export type InventoryItem = {
  action: ActionView | null; allergens: BatchAllergens;
  id: string; productId: string; code: string; name: string; brand: string | null; category: string | null;
  manufacturerBatchNumber: string | null; missingBatchReason: string | null;
  trackingMode: "PACKAGED" | "BULK"; unit: Unit; quantityQuality: "VERIFIED" | "ESTIMATED";
  quantityPerContainer: string | null; receivedQuantity: string; acceptedQuantity: string;
  rejectedQuantity: string; quarantinedQuantity: string; acceptedRemaining: string; quarantinedRemaining: string;
  receivedContainerCount: number | null; acceptedContainerCount: number | null;
  rejectedContainerCount: number | null; quarantinedContainerCount: number | null;
  remainingContainerCount: number; storage: string | null; quarantineStorage: string | null;
  dateType: "USE_BY" | "BEST_BEFORE" | "NOT_APPLICABLE" | "UNKNOWN";
  printedExpiryDate: string | null; printedDeadlineAt: string | null; missingDateReason: string | null;
  packagingCondition: string; deliveryTemperature: string | null; dispositionReason: string | null;
  qualityReviewNote: string | null; verificationFlags: string[]; product: Partial<ProductDraft>;
  purchasePrice: string | null; totalPurchaseCost: string | null; currency: string;
  costBasis: "PER_CONTAINER" | "PER_UNIT" | "TOTAL_BATCH" | null;
  receiptId: string; supplier: string; invoiceReference: string | null; receivedAt: string; notes: string | null;
};

export type InventoryListing = {
  items: InventoryItem[]; search: InventorySearch; total: number; pages: number; timeZone: string; asOf: string;
};
