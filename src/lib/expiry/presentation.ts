import { Temporal } from "@js-temporal/polyfill";
import type { Prisma } from "@/generated/prisma/client";
import type { BatchInput, Unit } from "@/lib/inventory/types";
import type { ActionView } from "./actions";

export const EXPIRY_PAGE_SIZE = 25;
export const expiryViews = [
  { value: "all", label: "All stock" },
  { value: "today", label: "Today" },
  { value: "three-days", label: "Next 3 days" },
  { value: "ten-days", label: "Next 10 days" },
  { value: "expired", label: "Past use-by" },
  { value: "review", label: "Quality review" },
  { value: "unknown", label: "Missing dates" },
] as const;
export type ExpiryView = typeof expiryViews[number]["value"];
export type ExpirySearch = { q: string; view: ExpiryView; dateType: "all" | "use-by" | "best-before"; page: number };
export type ExpiryCounts = Record<ExpiryView, number>;
export type PrintedDateStatus = { tone: "expired" | "review" | "unknown" | "today" | "upcoming" | "later" | "exempt"; label: string; days: number | null };

export function expirySearch(params: Record<string, string | string[] | undefined>): ExpirySearch {
  const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] ?? "" : value ?? "";
  const view = first(params.view);
  const dateType = first(params.dateType);
  const page = first(params.page);
  return {
    q: first(params.q).trim().slice(0, 150),
    view: expiryViews.some((item) => item.value === view) ? view as ExpiryView : "all",
    dateType: dateType === "use-by" || dateType === "best-before" ? dateType : "all",
    page: /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1,
  };
}

/** An amount suggested by the surplus forecast. It only fills in the form, which checks it again. */
export function suggestedGiveaway(params: Record<string, string | string[] | undefined>) {
  const give = params.give;
  return typeof give === "string" && /^\d{1,14}(?:\.\d{1,6})?$/.test(give) && Number(give) > 0 ? give : null;
}

export function expiryHref(search: ExpirySearch, changes: Partial<ExpirySearch> = {}): string {
  const next = { ...search, page: 1, ...changes };
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.view !== "all") params.set("view", next.view);
  if (next.dateType !== "all") params.set("dateType", next.dateType);
  if (next.page > 1) params.set("page", String(next.page));
  return `/expiry-management${params.size ? `?${params}` : ""}`;
}

export function expiryDates(asOf: string, timeZone: string) {
  const today = Temporal.Instant.from(asOf).toZonedDateTimeISO(timeZone).toPlainDate();
  // These are DATE comparison values, not local-midnight instants.
  const date = (days: number) => new Date(`${today.add({ days }).toString()}T00:00:00.000Z`);
  return {
    today: date(0), threeDays: date(3), tenDays: date(10),
    refreshAt: today.add({ days: 1 }).toZonedDateTime(timeZone).toInstant().toString(),
  };
}

export function expiryViewWhere(view: ExpiryView, dates: ReturnType<typeof expiryDates>): Prisma.InventoryBatchWhereInput {
  const dated = { dateType: { in: ["USE_BY", "BEST_BEFORE"] as ("USE_BY" | "BEST_BEFORE")[] } };
  switch (view) {
    case "today": return { ...dated, printedExpiryDate: dates.today };
    case "three-days": return { ...dated, printedExpiryDate: { gte: dates.today, lte: dates.threeDays } };
    case "ten-days": return { ...dated, printedExpiryDate: { gte: dates.today, lte: dates.tenDays } };
    case "expired": return { dateType: "USE_BY", printedExpiryDate: { lt: dates.today } };
    case "review": return { dateType: "BEST_BEFORE", printedExpiryDate: { lt: dates.today } };
    case "unknown": return { OR: [{ dateType: "UNKNOWN" }, { ...dated, printedExpiryDate: null }] };
    default: return {};
  }
}

export function printedDateStatus(dateType: BatchInput["dateType"], printedDate: string | null, asOf: string, timeZone: string): PrintedDateStatus {
  if (dateType === "NOT_APPLICABLE") return { tone: "exempt", label: "Printed date not applicable", days: null };
  if (dateType === "UNKNOWN" || !printedDate) return { tone: "unknown", label: "Date needs verification", days: null };
  try {
    const today = Temporal.Instant.from(asOf).toZonedDateTimeISO(timeZone).toPlainDate();
    const days = today.until(Temporal.PlainDate.from(printedDate.slice(0, 10)), { largestUnit: "days" }).days;
    const useBy = dateType === "USE_BY";
    if (days < 0) return { tone: useBy ? "expired" : "review", label: useBy ? "Past use-by · Do not use" : "Best-before passed · Review quality", days };
    if (days === 0) return { tone: "today", label: useBy ? "Use-by today" : "Best-before today", days };
    return { tone: days <= 10 ? "upcoming" : "later", label: `${useBy ? "Use-by" : "Best-before"} in ${days} ${days === 1 ? "day" : "days"}`, days };
  } catch {
    return { tone: "unknown", label: "Date needs verification", days: null };
  }
}

export type ExpiryItem = {
  id: string; code: string; manufacturerBatchNumber: string | null;
  name: string; brand: string | null; supplier: string;
  dateType: BatchInput["dateType"]; printedExpiryDate: string | null; missingDateReason: string | null;
  remaining: string; held: string; unit: Unit; estimated: boolean;
  containers: number | null; storage: string[]; hasOpenedContainers: boolean;
  eligible: string; printedDeadlineAt: string | null; action: ActionView | null;
};
export type ExpiryListing = {
  items: ExpiryItem[]; counts: ExpiryCounts; search: ExpirySearch;
  total: number; pages: number; locationName: string; timeZone: string; asOf: string; refreshAt: string;
  locationId: string; canManage: boolean; actionsAvailable: boolean;
};
