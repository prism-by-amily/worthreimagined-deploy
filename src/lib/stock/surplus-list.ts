import { Decimal } from "@/lib/inventory/quantities";
import type { ActionKind, ActionStatus } from "@/lib/expiry/actions";
import type { AllergenStatus } from "@/lib/allergens/allergens";
import type { StockOutlook } from "./outlook";
import type { SafeAmount, SurplusAdvice } from "./surplus";

/** "How busy will you be?" in percent above usual. Every level is worked out with the forecast, so switching is instant. */
export const busyLevels = [0, 10, 25, 50] as const;
export const BUSY_FACTORS = busyLevels.slice(1).map(percent => 1 + percent / 100);
export type BusyLevel = 0 | 1 | 2 | 3;
// Order matters: what someone can act on now comes first.
export const surplusGroups = ["give", "watch", "count", "learning", "used"] as const;
export type SurplusGroup = typeof surplusGroups[number];

export type SurplusPlan = { kind: ActionKind; status: ActionStatus; quantity: string; revision: number };
/** What the page needs from a batch record. Cost is per gram, millilitre or piece, or null when unknown. */
export type BatchFacts = { id: string | null; unitCost: string | null; eligible: string | null; plan: SurplusPlan | null; allergens: AllergenStatus | null };
export type SurplusBatch = BatchFacts & {
  code: string; at: string; leftover: string;
  /** Missing until the ingredient has enough recent counts. */
  safe: Pick<SafeAmount, "stock" | "unproven" | "passed" | "tested" | "record"> & { levels: { leftover: string; quantity: string }[] } | null;
};
export type SurplusItem = {
  productId: string; unit: string; name: string; categoryId: string | null; checkedAt: string;
  dailyUse: string; state: SurplusAdvice["state"]; days: number; batches: SurplusBatch[];
};
export type SurplusView = {
  items: SurplusItem[]; asOf: string; currency: string;
  /** Ingredients with a usable forecast, and those that need counts before one is possible. */
  checked: number; waiting: number;
};

const DAY = 86_400_000;
const noFacts: BatchFacts = { id: null, unitCost: null, eligible: null, plan: null, allergens: null };

/** One ingredient that may have food left over, or null when nothing is at risk. */
export function surplusItem(base: Pick<SurplusItem, "productId" | "unit" | "name" | "categoryId"> & { checkedAt: Date }, outlook: StockOutlook, surplus: SurplusAdvice | null, facts: (code: string, at: string) => BatchFacts | undefined): SurplusItem | null {
  if (outlook.state !== "ready" || !surplus) return null;
  const amounts = surplus.state === "ready" ? surplus.batches : [];
  return {
    ...base, checkedAt: base.checkedAt.toISOString(), dailyUse: outlook.dailyUse, state: surplus.state, days: surplus.state === "count_again" ? 0 : surplus.days,
    batches: outlook.losses.filter(loss => loss.likely).map(({ code, at, quantity: leftover }) => {
      const safe = amounts.find(row => row.code === code && row.at === at);
      return { ...noFacts, ...facts(code, at), code, at, leftover, safe: safe ? {
        stock: safe.stock, unproven: safe.unproven, passed: safe.passed, tested: safe.tested, record: safe.record,
        levels: [{ leftover: safe.leftover, quantity: safe.quantity }, ...safe.busier ?? []],
      } : null };
    }),
  };
}

/** Enough counts for a daily rate, so the absence of a warning means something. */
export const forecastable = (outlook: StockOutlook) => outlook.state === "ready" && !outlook.shortHistory;

/** The amount a batch can offer at a level. Unproven amounts are never offered. */
export function spare(batch: SurplusBatch, level: BusyLevel) {
  const amount = batch.safe && batch.safe.unproven === null ? batch.safe.levels[level]?.quantity ?? "0" : "0";
  // Opened and held stock can't be planned for redistribution, whatever the forecast says.
  return batch.eligible === null ? amount : Decimal.min(amount, batch.eligible).toFixed();
}
export const left = (batch: SurplusBatch, level: BusyLevel) => batch.safe?.levels[level]?.leftover ?? batch.leftover;
export const openPlan = (batch: SurplusBatch) => batch.plan && (batch.plan.status === "PLANNED" || batch.plan.status === "IN_PROGRESS") ? batch.plan : null;
const add = (values: string[]) => values.reduce((total, value) => total.plus(value), new Decimal(0)).toFixed();

/** One ingredient's totals at a level. All its batches share a unit, so they can be added. */
export function atLevel(item: SurplusItem, level: BusyLevel) {
  const spareNow = add(item.batches.map(batch => spare(batch, level))), leftover = add(item.batches.map(batch => left(batch, level)));
  const group: SurplusGroup = item.state === "learning" ? "learning" : item.state === "count_again" ? "count"
    : new Decimal(spareNow).gt(0) ? "give" : new Decimal(leftover).gt(0) ? "watch" : "used";
  const acting = group === "give" ? item.batches.filter(batch => new Decimal(spare(batch, level)).gt(0)) : item.batches;
  return { group, spare: spareNow, leftover, at: acting.map(batch => batch.at).sort()[0], stock: add(item.batches.map(batch => batch.safe?.stock ?? "0")) };
}

/** How far trade can rise before nothing is spare, as an index into `busyLevels`. Null when nothing is spare as usual. */
export function holdsUntil(item: SurplusItem): BusyLevel | null {
  const held = busyLevels.map((_, level) => level as BusyLevel).filter(level => atLevel(item, level).group === "give");
  return held.length ? held[held.length - 1] : null;
}

export function selectSurplus(items: SurplusItem[], { q, categoryId, group, level }: { q: string; categoryId: string; group: SurplusGroup | ""; level: BusyLevel }) {
  const text = q.trim().toLowerCase();
  const rows = items.filter(item => item.name.toLowerCase().includes(text) && (!categoryId || item.categoryId === categoryId)).map(item => ({ item, now: atLevel(item, level) }));
  const counts = Object.fromEntries(surplusGroups.map(name => [name, rows.filter(row => row.now.group === name).length])) as Record<SurplusGroup, number>;
  return { counts, rows: rows.filter(row => !group || row.now.group === group).sort((a, b) =>
    surplusGroups.indexOf(a.now.group) - surplusGroups.indexOf(b.now.group) || Date.parse(a.now.at) - Date.parse(b.now.at) || a.item.name.localeCompare(b.item.name, "en-GB", { sensitivity: "base", numeric: true })) };
}

/** Where each batch is expected to go. Rounded like the labels, so used + kept + spare always equals stock. */
export function split(item: SurplusItem, batches: SurplusBatch[], level: BusyLevel) {
  const round = (value: string) => item.unit === "EACH" ? new Decimal(value).floor() : new Decimal(value).div(10).round().mul(10);
  let stock = new Decimal(0), leftover = new Decimal(0), free = new Decimal(0);
  for (const batch of batches) if (batch.safe) {
    stock = stock.plus(round(batch.safe.stock)); leftover = leftover.plus(round(left(batch, level))); free = free.plus(spare(batch, level));
  }
  return { stock: stock.toFixed(), used: stock.minus(leftover).toFixed(), kept: leftover.minus(free).toFixed(), spare: free.toFixed() };
}

/** Purchase cost of what is spare. Batches without a recorded cost are counted, never guessed. */
export function spareValue(items: SurplusItem[], level: BusyLevel, currency: string) {
  let known = new Decimal(0), unknown = 0, costed = 0;
  for (const batch of items.flatMap(item => item.batches)) {
    const amount = new Decimal(spare(batch, level));
    if (amount.isZero()) continue;
    if (batch.unitCost === null) unknown++; else { costed++; known = known.plus(amount.mul(batch.unitCost)); }
  }
  return { money: costed ? { minorUnits: known.mul(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0), currency } : null, unknown };
}

/** How often the limits held when past weeks were replayed, across every batch shown. */
export function trackRecord(items: SurplusItem[]) {
  const rows = items.flatMap(item => item.batches).flatMap(batch => batch.safe ?? []);
  return { passed: rows.reduce((sum, row) => sum + row.passed, 0), tested: rows.reduce((sum, row) => sum + row.tested, 0) };
}

/** Days from now to a deadline, and how long the batch would really take to use at this level. */
export function useUp(item: SurplusItem, batch: SurplusBatch, level: BusyLevel, asOf: string) {
  const days = Math.max(0, (Date.parse(batch.at) - Date.parse(asOf)) / DAY), rate = Number(item.dailyUse) * (1 + busyLevels[level] / 100);
  return { days, needed: rate > 0 ? days + Number(left(batch, level)) / rate : null };
}

/** The soonest batch with food to spare and no plan yet. */
export const nextToPlan = (item: SurplusItem, level: BusyLevel) => item.batches.filter(batch => !openPlan(batch) && new Decimal(spare(batch, level)).gt(0)).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).at(0);

export type Notice = { kind: "first" | "sturdy" | "growing" | "count" | "learning"; item: SurplusItem; also: number };
/** What stands out across the kitchen. Each one is a fact from the forecast, with somewhere to go next. */
export function notices(items: SurplusItem[], level: BusyLevel): Notice[] {
  const { rows } = selectSurplus(items, { q: "", categoryId: "", group: "", level });
  const inGroup = (group: SurplusGroup) => rows.filter(row => row.now.group === group).map(row => row.item);
  const found: Notice[] = [], say = (kind: Notice["kind"], from: SurplusItem[]) => { if (from.length) found.push({ kind, item: from[0], also: from.length - 1 }); };
  const unplanned = inGroup("give").flatMap(item => { const batch = nextToPlan(item, level); return batch ? [{ item, at: Date.parse(batch.at) }] : []; }).sort((a, b) => a.at - b.at).map(row => row.item);
  say("first", unplanned);
  say("sturdy", inGroup("give").filter(item => item !== unplanned[0] && holdsUntil(item) === busyLevels.length - 1));
  say("count", inGroup("count"));
  say("growing", inGroup("watch").filter(item => item.batches.some(batch => batch.safe?.unproven === "growing")));
  say("learning", inGroup("learning").sort((a, b) => b.days - a.days));
  return found.slice(0, 4);
}
