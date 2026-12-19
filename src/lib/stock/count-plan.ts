import { Temporal } from "@js-temporal/polyfill";
import type { Lot } from "./fefo";
import { CHECK_SELECTION_LIMIT } from "./ingredient-selection";
import type { StockOutlook } from "./outlook";

/**
 * Which ingredients to count today. Dates on the batches decide how often, not the type
 * of food, and nothing is capped or hidden: large lists are split by storage area.
 */
const SHORT_LIFE_DAYS = 30, NEAR_USE_BY_DAYS = 10, WASTE_DAYS = 7, RUN_OUT_DAYS = 2;
// Estimates weaken after two days and stop after seven, so counts must arrive before that.
export const SHORT_EVERY = 2, LONG_EVERY = 6;
const MIN_LONG_GAP = 3, DAY = 86_400_000;
// The limits a single stock check accepts.
const CHECK_BATCHES = 500, CHECK_ROWS = 1000;

// Order matters: this is how the list is sorted.
export const countReasons = ["waste", "runout", "review", "new", "undated", "routine"] as const;
export type CountReason = typeof countReasons[number];
export type CountArea = { id: string | null; name: string };
export type CountCandidate = {
  productId: string; name: string; lots: Lot[]; outlook: StockOutlook | null; lastCheck: Date | null;
  /** Hours set by a manager, which always win over the automatic choice. */
  everyHours: number | null;
  /** Where its stock is, main area first. */
  areas: CountArea[];
  batches: number; rows: number;
};
export type PlannedCount = { productId: string; name: string; reason: CountReason; at: string | null; lastCheck: string | null; alsoIn: string[]; batches: number; rows: number };
export type CountAreaPlan = CountArea & { urgent: number; items: PlannedCount[] };
export type CountPlan = { asOf: string; due: number; urgent: number; inProgress: number; countedToday: number; tomorrow: number; areas: CountAreaPlan[] };

const isUrgent = (reason: CountReason) => reason === "waste" || reason === "runout";
const mod = (value: number, size: number) => ((value % size) + size) % size;
/** A fixed position per ingredient, so counts settle into an even rota without storing one. */
const slot = (productId: string) => [...productId].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 7);

function risk(outlook: StockOutlook | null, now: number): { reason: CountReason; at: string | null } | null {
  if (!outlook) return null;
  if (outlook.state === "unavailable") return outlook.reason === "needs_review" ? { reason: "review", at: null } : null;
  if (outlook.shortHistory) return null;
  const loss = outlook.losses.find(row => row.likely && Date.parse(row.at) <= now + WASTE_DAYS * DAY);
  if (loss) return { reason: "waste", at: loss.at };
  return outlook.runsOutAt && Date.parse(outlook.runsOutAt) <= now + RUN_OUT_DAYS * DAY ? { reason: "runout", at: outlook.runsOutAt } : null;
}

export function countDue(item: Pick<CountCandidate, "productId" | "lots" | "outlook" | "lastCheck" | "everyHours">, asOf: Date, dayOf: (time: number) => number) {
  const now = asOf.getTime(), today = dayOf(now), last = item.lastCheck?.getTime() ?? null;
  const found = risk(item.outlook, now), undated = item.lots.some(lot => lot.kind === "unknown");
  const why = found ?? { reason: (last === null ? "new" : undated ? "undated" : "routine") as CountReason, at: null };
  if (item.everyHours !== null) {
    if (last === null) return { ...why, day: today, due: true };
    const next = last + item.everyHours * 3_600_000, day = dayOf(next);
    // Whole days are due from that morning. Shorter gaps are due at the exact time.
    return { ...why, day, due: item.everyHours < 24 ? next <= now : day <= today };
  }
  const short = undated || item.lots.some(lot => lot.kind === "use_by" && lot.deadline !== null
    && (lot.deadline - lot.arrivedAt <= SHORT_LIFE_DAYS * DAY || lot.deadline - now <= NEAR_USE_BY_DAYS * DAY));
  const every = short || found ? SHORT_EVERY : LONG_EVERY, position = slot(item.productId);
  if (last === null) {
    // A new kitchen's long-life food is first counted over several days, not all at once.
    const wait = every === LONG_EVERY ? mod(position - today, every) : 0;
    return { ...why, day: today + wait, due: wait === 0 };
  }
  const lastDay = dayOf(last);
  let gap = mod(position - lastDay, every) || every;
  // After an off-rota count, catch up with the rota without asking again straight away.
  if (every === LONG_EVERY && gap < MIN_LONG_GAP) gap += MIN_LONG_GAP - 1;
  return { ...why, day: lastDay + gap, due: lastDay + gap <= today };
}

export function buildCountPlan(items: CountCandidate[], open: Set<string>, asOf: Date, timeZone: string): CountPlan {
  const dayOf = (time: number) => {
    const { year, month, day } = Temporal.Instant.fromEpochMilliseconds(time).toZonedDateTimeISO(timeZone);
    return Date.UTC(year, month - 1, day) / DAY;
  };
  const today = dayOf(asOf.getTime()), areas = new Map<string | null, CountAreaPlan>();
  let inProgress = 0, countedToday = 0, tomorrow = 0;
  for (const item of items) {
    const { due, day, reason, at } = countDue(item, asOf, dayOf);
    // Someone is already counting it, so nobody else should be asked to.
    if (open.has(item.productId)) { inProgress++; continue; }
    if (!due) {
      if (item.lastCheck && dayOf(item.lastCheck.getTime()) === today) countedToday++;
      if (day === today + 1) tomorrow++;
      continue;
    }
    const [main = { id: null, name: "No storage area" }, ...rest] = item.areas;
    const area = areas.get(main.id) ?? { ...main, urgent: 0, items: [] };
    areas.set(main.id, area);
    if (isUrgent(reason)) area.urgent++;
    area.items.push({ productId: item.productId, name: item.name, reason, at, lastCheck: item.lastCheck?.toISOString() ?? null, alsoIn: rest.map(row => row.name), batches: item.batches, rows: item.rows });
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "en-GB", { sensitivity: "base", numeric: true });
  const list = [...areas.values()].sort((a, b) => Number(a.id === null) - Number(b.id === null) || b.urgent - a.urgent || byName(a, b));
  for (const area of list) area.items.sort((a, b) => countReasons.indexOf(a.reason) - countReasons.indexOf(b.reason)
    || (a.at ? Date.parse(a.at) : 0) - (b.at ? Date.parse(b.at) : 0) || byName(a, b) || a.productId.localeCompare(b.productId));
  return {
    asOf: asOf.toISOString(), inProgress, countedToday, tomorrow, areas: list,
    due: list.reduce((sum, area) => sum + area.items.length, 0), urgent: list.reduce((sum, area) => sum + area.urgent, 0),
  };
}

/** The most urgent ingredients that fit in one stock check. Always at least one. */
export function nextCountList(items: PlannedCount[]) {
  let batches = 0, rows = 0;
  const end = items.slice(0, CHECK_SELECTION_LIMIT).findIndex((item, index) => {
    batches += item.batches; rows += item.rows;
    return index > 0 && (batches > CHECK_BATCHES || rows > CHECK_ROWS);
  });
  return items.slice(0, end === -1 ? CHECK_SELECTION_LIMIT : end);
}
