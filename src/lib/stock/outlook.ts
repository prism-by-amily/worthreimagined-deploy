import { Temporal } from "@js-temporal/polyfill";
import { Decimal } from "@/lib/inventory/quantities";
import { byDeadline, drawOldestFirst, drawSinceCount, type Expiry, type Lot } from "./fefo";

type Quantity = InstanceType<typeof Decimal>;

export type Check = {
  productId: string; unit: string; startAt: Date; endAt: Date;
  closingQuantity: { toString(): string }; totalConsumptionQuantity: { toString(): string } | null;
  dataQuality: string; qualityFlags: string[]; stockout: boolean;
};
export type OutlookReason = "not_enough_history" | "check_needed" | "needs_review" | "historical_range" | "out_of_stock";
export type StockProjection = { period: "daily" | "weekly" | "monthly"; endAt: string; balance: string; early: boolean };
/** Stock expected to pass its use-by unused. `likely` hides amounts too small or distant to act on. */
export type StockLoss = { code: string; quantity: string; at: string; likely: boolean };
export type DatedStock = { code: string; quantity: string; at: string };
/** Current ledger balances for one ingredient and unit, plus use already recorded since its last count. */
export type StockNow = { lots: Lot[]; held: Quantity; recordedUse: Quantity };
// Initial policy, not a fitted parameter: an interval seven days older has half
// the influence of an otherwise equivalent recent interval.
export const OUTLOOK_HALF_LIFE_DAYS = 7;
export const OUTLOOK_WINDOW_DAYS = 28;
// Expected use since the last count is an assumption that weakens with time.
export const OUTLOOK_FRESH_DAYS = 2;
export const OUTLOOK_MAX_AGE_DAYS = 7;
// Counts minutes apart catch one burst of use. Scaled to a day it can empty a full shelf.
export const OUTLOOK_MIN_HISTORY_DAYS = 1;
const LOSS_WARNING_DAYS = 28;
const SMALL_LOSS = 0.05;
export type StockOutlook = {
  weekEndAt: string;
  /** Recorded stock that can be used: not held, and not past a use-by date. */
  recorded: string; held: string; undated: string;
  expired: DatedStock[]; pastBestBefore: DatedStock[];
} & (
  { state: "unavailable"; reason: OutlookReason } |
  { state: "ready"; asOf: string; stock: string; uncertain: boolean;
    /** Too little history for a daily rate: `stock` is the recorded balance, and losses are never likely. */
    shortHistory: boolean; runsOutAt: string | null; losses: StockLoss[];
    balance: string; dailyUse: string; historyDays: number; periods: number; sampleChecks: number; early: boolean; projections: StockProjection[] }
);

const DAY = 86_400_000;
const unreliable = ["BACKDATED_TRANSACTION", "LATE_MOVEMENT", "LATE_MOVEMENT_BEFORE_OPENING", "STOCK_ADJUSTMENT", "INCONSISTENT_MOVEMENT_TIMELINE"];

const iso = (time: number) => new Date(time).toISOString();
const text = (quantity: Quantity) => quantity.toDecimalPlaces(6).toFixed();
const total = (lots: { quantity: Quantity }[]) => lots.reduce((sum, lot) => sum.plus(lot.quantity), new Decimal(0));
const dated = ({ lot, quantity, at }: Expiry): DatedStock => ({ code: lot.code, quantity: text(quantity), at: iso(at) });

/** Usable intervals for the latest check's ingredient and unit, oldest first. */
export function reliablePeriods(checks: Check[], latest: Check, from: number) {
  return checks.filter(check => check.productId === latest.productId && check.unit === latest.unit &&
    check.dataQuality === "ESTIMATED" && !check.stockout && !check.qualityFlags.some(flag => unreliable.includes(flag)) &&
    check.startAt.getTime() >= from && check.endAt <= latest.endAt && check.endAt > check.startAt &&
    check.totalConsumptionQuantity !== null && new Decimal(check.totalConsumptionQuantity.toString()).isFinite() &&
    new Decimal(check.totalConsumptionQuantity.toString()).gte(0)
  ).sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
}

/** Take expected use since the count from the oldest batches. Recorded use already left the ledger. */
export function stockAfterUse(now: StockNow, countedAt: number, at: number, perMs: Quantity) {
  const elapsed = at - countedAt, unrecorded = Decimal.max(0, perMs.mul(elapsed).minus(now.recordedUse));
  const lots = now.lots.filter(lot => lot.quantity.gt(0));
  return { ...drawSinceCount(lots, countedAt, at, elapsed > 0 ? unrecorded.div(elapsed) : new Decimal(0)), used: unrecorded.plus(now.recordedUse) };
}

/** A conditional quantity trend, never a claim about usable surplus or order needs. */
export function stockOutlook(checks: Check[], now: StockNow, asOf: Date, timeZone: string, historicalRange = false): StockOutlook {
  const local = Temporal.Instant.from(asOf.toISOString()).toZonedDateTimeISO(timeZone);
  const nextMonday = local.toPlainDate().add({ days: 8 - local.dayOfWeek }).toZonedDateTime(timeZone);
  const targets = [
    { period: "daily" as const, end: local.toPlainDate().add({ days: 1 }).toZonedDateTime(timeZone) },
    { period: "weekly" as const, end: nextMonday },
    { period: "monthly" as const, end: local.toPlainDate().with({ day: 1 }).add({ months: 1 }).toZonedDateTime(timeZone) },
  ];
  const weekEndAt = nextMonday.toInstant().toString();
  const at = asOf.getTime(), lots = now.lots.filter(lot => lot.quantity.gt(0)).sort(byDeadline);
  const isPast = (lot: Lot) => lot.deadline !== null && lot.deadline <= at;
  const asExpiry = (lot: Lot): Expiry => ({ lot, quantity: lot.quantity, at: lot.deadline! });
  const usable = lots.filter(lot => !(lot.kind === "use_by" && isPast(lot)));
  // Facts from batch records. They hold even when usage cannot be estimated.
  const facts = (stock: Lot[], expired: Expiry[]) => ({
    weekEndAt, recorded: text(total(usable)), held: text(now.held), expired: expired.map(dated),
    undated: text(total(stock.filter(lot => lot.kind === "unknown"))),
    pastBestBefore: stock.filter(lot => lot.kind === "best_before" && isPast(lot)).map(asExpiry).map(dated),
  });
  const unavailable = (reason: OutlookReason): StockOutlook => ({ ...facts(usable, lots.filter(lot => !usable.includes(lot)).map(asExpiry)), state: "unavailable", reason });
  if (historicalRange) return unavailable("historical_range");
  const [latest] = [...checks].sort((a, b) => b.endAt.getTime() - a.endAt.getTime());
  if (!latest) return unavailable("not_enough_history");
  const checkedAt = latest.endAt.getTime();
  if (!Number.isFinite(checkedAt) || checkedAt > at) return unavailable("check_needed");
  // Recorded stock is the last count adjusted by every later movement, so zero
  // stays true however old the count is, until something is delivered.
  if (!usable.length) return unavailable("out_of_stock");
  if (at - checkedAt > OUTLOOK_MAX_AGE_DAYS * DAY) return unavailable("check_needed");
  const closing = new Decimal(latest.closingQuantity.toString());
  if (!closing.isFinite() || closing.lt(0)) return unavailable("needs_review");
  if (latest.dataQuality === "NEEDS_REVIEW" || latest.qualityFlags.some(flag => unreliable.includes(flag))) return unavailable("needs_review");

  // Two valid intervals represent at least three checks. Use their actual elapsed
  // time even for same-day checks, and label short histories as early estimates.
  const periods = reliablePeriods(checks, latest, at - OUTLOOK_WINDOW_DAYS * DAY);
  if (periods.some((check, i) => i > 0 && check.startAt < periods[i - 1].endAt)) return unavailable("needs_review");
  const duration = periods.reduce((sum, check) => sum + check.endAt.getTime() - check.startAt.getTime(), 0);
  if (periods.length < 2) return unavailable("not_enough_history");
  // r = sum(w_i * consumption_i) / sum(w_i * elapsed_i)
  // w_i = 2 ^ (-age_i_in_days / half_life_in_days).
  let weightedUsed = new Decimal(0), weightedDuration = new Decimal(0);
  for (const check of periods) {
    const ageDays = (asOf.getTime() - check.endAt.getTime()) / DAY;
    // A weight is a ratio, not a quantity. Decimal powers were about 90% of the run time.
    const weight = new Decimal(2 ** (-ageDays / OUTLOOK_HALF_LIFE_DAYS));
    weightedUsed = weightedUsed.plus(weight.mul(check.totalConsumptionQuantity!.toString()));
    weightedDuration = weightedDuration.plus(weight.mul(check.endAt.getTime() - check.startAt.getTime()));
  }
  const perMs = weightedUsed.div(weightedDuration);
  const elapsed = at - checkedAt;
  const shortHistory = duration < OUTLOOK_MIN_HISTORY_DAYS * DAY;
  const since = stockAfterUse(now, checkedAt, at, shortHistory ? new Decimal(0) : perMs);
  const ahead = drawOldestFirst(since.left, at, Infinity, perMs);
  const stock = total(since.left), emptyAt = since.emptyAt ?? ahead.emptyAt;
  const losses = ahead.expired.map((loss): StockLoss => ({ ...dated(loss),
    likely: !shortHistory && loss.at <= at + LOSS_WARNING_DAYS * DAY && loss.quantity.gte(loss.lot.quantity.mul(SMALL_LOSS)) && (latest.unit !== "EACH" || loss.quantity.gte(1)) }));
  const projections: StockProjection[] = targets.map(({ period, end }) => {
    const endAt = Number(end.epochMilliseconds), horizon = endAt - checkedAt;
    const lost = total(ahead.expired.filter(loss => loss.at <= endAt));
    // Below zero this is unmet demand: every loss happens before stock runs out.
    return { period, endAt: end.toInstant().toString(), balance: text(stock.minus(lost).minus(perMs.mul(endAt - at))), early: duration < Math.max(7 * DAY, horizon) };
  });
  const sampleChecks = new Set(periods.flatMap(check => [check.startAt.getTime(), check.endAt.getTime()])).size;
  return {
    ...facts(since.left, since.expired), state: "ready", asOf: asOf.toISOString(), stock: text(stock),
    uncertain: elapsed > OUTLOOK_FRESH_DAYS * DAY, shortHistory,
    // Beyond ten years is not a date worth showing, and would overflow Date.
    runsOutAt: emptyAt !== null && emptyAt < at + 3650 * DAY ? iso(emptyAt) : null,
    losses, balance: projections[1].balance, dailyUse: text(perMs.mul(DAY)), historyDays: duration / DAY, periods: periods.length, sampleChecks,
    early: projections.some(projection => projection.early), projections,
  };
}
