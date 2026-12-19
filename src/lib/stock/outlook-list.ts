import { Temporal } from "@js-temporal/polyfill";
import { Decimal } from "@/lib/inventory/quantities";
import type { StockOutlook } from "./outlook";

export const OUTLOOK_PAGE_SIZE = 25;
// Order matters: this is how urgently each group needs someone to act.
export const outlookStatuses = ["out", "soon", "expiring", "review", "check", "learning", "ok"] as const;
export type OutlookStatus = typeof outlookStatuses[number];
// "waste" cuts across statuses: stock can run out this week and still expire first.
export const outlookFilters = [...outlookStatuses, "waste"] as const;
export type OutlookFilter = typeof outlookFilters[number];
export const outlookSorts = ["urgent", "name", "oldest"] as const;
export type OutlookSort = typeof outlookSorts[number];
export type OutlookRow = {
  productId: string; unit: string; name: string; categoryId: string | null; checkedAt: string;
  /** Estimated usable stock now, or the recorded balance when there is no estimate. */
  left: string; estimated: boolean; uncertain: boolean; early: boolean;
  status: OutlookStatus; dailyUse: string | null; runsOutAt: string | null;
  /** Past use-by already, and likely to pass it unused. */
  expired: string | null; waste: { quantity: string; at: string; batches: number } | null;
};
type Latest = Pick<OutlookRow, "productId" | "unit" | "name" | "categoryId"> & { checkedAt: Date };

const DAY = 86_400_000;
const sum = (rows: { quantity: string }[]) => rows.reduce((total, row) => total.plus(row.quantity), new Decimal(0)).toFixed();

/** Reduce an ingredient's forecast to the one line someone scans in a long list. */
export function outlookRow({ checkedAt, ...latest }: Latest, outlook: StockOutlook, asOf: Date): OutlookRow {
  const expired = outlook.expired.length ? sum(outlook.expired) : null;
  const row = { ...latest, checkedAt: checkedAt.toISOString(), left: outlook.recorded, estimated: false, uncertain: false, early: false, dailyUse: null, runsOutAt: null, expired, waste: null };
  if (outlook.state === "unavailable") return { ...row, status: ({ out_of_stock: "out", needs_review: "review", not_enough_history: "learning", check_needed: "check", historical_range: "check" } as const)[outlook.reason] };
  // A burst of use between close counts is not a daily rate, so make no claim from it.
  if (outlook.shortHistory) return { ...row, status: "learning" };
  const likely = outlook.losses.filter(loss => loss.likely), { runsOutAt } = outlook;
  return { ...row, left: outlook.stock, estimated: outlook.asOf !== row.checkedAt, uncertain: outlook.uncertain, dailyUse: outlook.dailyUse, runsOutAt,
    early: outlook.projections.some(item => item.period === "weekly" && item.early),
    waste: likely.length ? { quantity: sum(likely), at: likely[0].at, batches: likely.length } : null,
    status: runsOutAt && Date.parse(runsOutAt) <= asOf.getTime() + 7 * DAY ? "soon" : expired || likely.length ? "expiring" : "ok" };
}

export function selectOutlook(rows: OutlookRow[], filter: { q: string; categoryId: string; status: OutlookFilter | ""; sort: OutlookSort; page: number }) {
  const q = filter.q.trim().toLowerCase();
  const matching = rows.filter(row => row.name.toLowerCase().includes(q) && (!filter.categoryId || row.categoryId === filter.categoryId));
  const counts = { all: matching.length, ...Object.fromEntries(outlookFilters.map(status => [status, 0])) } as Record<OutlookFilter | "all", number>;
  const losing = (row: OutlookRow) => row.expired !== null || row.waste !== null;
  for (const row of matching) { counts[row.status]++; if (losing(row)) counts.waste++; }
  const byName = (a: OutlookRow, b: OutlookRow) => a.name.localeCompare(b.name, "en-GB", { sensitivity: "base", numeric: true }) || a.productId.localeCompare(b.productId) || a.unit.localeCompare(b.unit);
  const time = (value: string | null) => value ? Date.parse(value) : Number.MAX_SAFE_INTEGER;
  // Within a group, whatever happens first comes first: passing a use-by or running out.
  const soonest = (row: OutlookRow) => row.expired ? 0 : Math.min(time(row.waste?.at ?? null), time(row.runsOutAt));
  const selected = matching.filter(row => !filter.status || (filter.status === "waste" ? losing(row) : row.status === filter.status)).sort((a, b) =>
    filter.sort === "urgent" ? outlookStatuses.indexOf(a.status) - outlookStatuses.indexOf(b.status) || soonest(a) - soonest(b) || byName(a, b)
    : filter.sort === "oldest" ? time(a.checkedAt) - time(b.checkedAt) || byName(a, b) : byName(a, b));
  // Rows can leave a filter between refreshes; never strand someone past the end.
  const page = Math.min(filter.page, Math.max(1, Math.ceil(selected.length / OUTLOOK_PAGE_SIZE)));
  return { items: selected.slice((page - 1) * OUTLOOK_PAGE_SIZE, page * OUTLOOK_PAGE_SIZE), total: selected.length, page, counts };
}

export function runOutLabel(row: Pick<OutlookRow, "status" | "runsOutAt">, asOf: string, timeZone: string) {
  if (row.status === "out") return "Out of stock";
  if (row.status === "review") return "Review last count";
  if (row.status === "check") return "Needs a fresh count";
  if (row.status === "learning") return "Needs a day of counts";
  if (!row.runsOutAt) return "No recent use";
  if (Date.parse(row.runsOutAt) <= Date.parse(asOf)) return "May have run out";
  const day = (value: string) => Temporal.Instant.from(value).toZonedDateTimeISO(timeZone).toPlainDate();
  const days = day(asOf).until(day(row.runsOutAt)).days;
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days > 28) return "Not within 4 weeks";
  return new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short" }).format(new Date(row.runsOutAt));
}

/** A deadline is exclusive: stock dated the 17th is lost at midnight, when the 18th starts. */
export function deadlineDay(at: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short" }).format(new Date(Date.parse(at) - 1));
}
