import { Decimal } from "@/lib/inventory/quantities";
import { byDeadline, drawOldestFirst } from "./fefo";
import { OUTLOOK_WINDOW_DAYS, reliablePeriods, stockAfterUse, type Check, type StockNow, type StockOutlook } from "./outlook";

/**
 * How much of a batch can leave without the kitchen running short. The outlook uses
 * average use, which busy days exceed about half the time. This uses a level the
 * kitchen should stay under 95% of the time, widened by how wrong past forecasts were.
 */
export const SURPLUS_PREVIEW_DAYS = 14;
export const SURPLUS_PROVEN_DAYS = 28;
export const SURPLUS_HISTORY_DAYS = 84;
const TARGET = 0.95, MIN_PERIODS = 5, MIN_TESTS = 10, MIN_SPREAD = 0.1, MAX_DRIFT = 0.3, MAX_UNEVEN = 0.3, DAY = 86_400_000;

export type SafeAmount = {
  code: string; at: string; leftover: string; quantity: string;
  /** Why this amount must not be relied on yet, or null when it may start a plan. */
  unproven: "days" | "record" | "growing" | "uneven" | null;
  /** `passed` of `tested` past forecasts held. `record` has one character each, oldest first: 1 held, 0 missed. */
  passed: number; tested: number; record: string;
  /** Usable stock in this batch now, after the use expected since the last count. */
  stock: string;
  /** The same batch if the kitchen is busier than usual, one entry per requested factor. */
  busier?: { leftover: string; quantity: string }[];
};
export type SurplusAdvice =
  { state: "learning"; days: number } | { state: "count_again" } | { state: "ready"; days: number; batches: SafeAmount[] };
export type Use = { start: number; end: number; days: number; used: number };

// Statistics here are plain numbers; stock arithmetic below stays decimal and rounds down.
/**
 * One-sided 97.5% Student's t value: fewer counts need a wider margin. Food is offered
 * more often when use was underestimated, so a 95% margin held less often than that.
 */
function studentT(freedom: number) {
  const z = 1.959964;
  return z + (z ** 3 + z) / (4 * freedom) + (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * freedom ** 2);
}

/** Expected use and its spread for any number of days, from what was known at `at`. */
function fit(history: Use[], at: number) {
  const recent = history.filter(row => row.end <= at && row.start >= at - OUTLOOK_WINDOW_DAYS * DAY);
  if (recent.length < MIN_PERIODS) return null;
  let used = 0, days = 0, squares = 0;
  for (const row of recent) {
    const weight = 2 ** (-(at - row.end) / DAY / 7);
    used += weight * row.used; days += weight * row.days; squares += weight * weight * row.days;
  }
  const rate = used / days;
  // Identical counts do not prove use never varies, so keep a minimum spread.
  const variance = Math.max((MIN_SPREAD * rate) ** 2, recent.reduce((sum, row) => sum + (row.used - rate * row.days) ** 2 / row.days, 0) / (recent.length - 1));
  return { rate, uneven: Math.sqrt(variance) > MAX_UNEVEN * rate, margin: studentT(recent.length - 1), spread: (length: number) => Math.sqrt(variance * length + variance * squares / days ** 2 * length ** 2) };
}

/** The margin that would have covered 95% of past misses, never less than the statistical one. */
function learned(misses: number[], margin: number) {
  if (!misses.length) return margin;
  const sorted = [...misses].sort((a, b) => a - b);
  return Math.max(margin, sorted[Math.min(sorted.length, Math.ceil(TARGET * (sorted.length + 1))) - 1]);
}

/**
 * Cautious use over a number of days. Each past count is replayed using only what
 * was known then, so `passed` is an honest score rather than a fit to the answers.
 */
export function cautiousUse(history: Use[], at: number, days: number) {
  const misses: { known: number; miss: number }[] = [];
  let record = "";
  for (let i = MIN_PERIODS; i < history.length; i++) {
    const origin = history[i - 1].end, past = fit(history.slice(0, i), origin);
    let length = 0, used = 0, end = origin;
    for (let j = i; j < history.length && length < days && history[j].start - end < 60_000; j++) { length += history[j].days; used += history[j].used; end = history[j].end; }
    // Counts drift by minutes, so a window a little short of whole days still counts.
    if (!past || length < days - 0.1) continue;
    const spread = past.spread(length), over = used - past.rate * length;
    const margin = learned(misses.filter(row => row.known <= origin).map(row => row.miss), past.margin);
    record += over <= margin * spread ? "1" : "0";
    misses.push({ known: end, miss: spread > 0 ? over / spread : over > 0 ? Infinity : 0 });
  }
  const now = fit(history, at);
  if (!now) return null;
  const spread = now.spread(days), margin = learned(misses.map(row => row.miss), now.margin);
  // Forecasts that keep coming out low mean use is growing, even if each miss was covered.
  const drift = misses.reduce((sum, row) => sum + row.miss, 0) / Math.max(1, misses.length);
  return { amount: now.rate * days + (spread > 0 ? margin * spread : 0), passed: record.replaceAll("0", "").length, tested: misses.length, record, drift, uneven: now.uneven };
}

/**
 * `busier` asks "what if use is this many times higher from now on?", in ascending order.
 * Only factors above 1 make sense: a quieter guess would offer more than the replayed
 * forecasts support, so an amount can shrink here but never grow.
 */
export function surplusAdvice(checks: Check[], now: StockNow, asOf: Date, outlook: StockOutlook, busier: readonly number[] = []): SurplusAdvice | null {
  if (outlook.state !== "ready") return null;
  const likely = outlook.losses.filter(loss => loss.likely);
  if (!likely.length) return null;
  if (outlook.uncertain) return { state: "count_again" };
  const at = asOf.getTime(), latest = checks.reduce((a, b) => a.endAt >= b.endAt ? a : b), countedAt = latest.endAt.getTime();
  const history = reliablePeriods(checks, latest, at - SURPLUS_HISTORY_DAYS * DAY).map((row): Use => ({
    start: row.startAt.getTime(), end: row.endAt.getTime(), days: (row.endAt.getTime() - row.startAt.getTime()) / DAY, used: Number(row.totalConsumptionQuantity),
  }));
  const days = Math.round(history.reduce((sum, row) => sum + row.days, 0));
  if (days < SURPLUS_PREVIEW_DAYS || history.length < MIN_PERIODS) return { state: "learning", days };

  const perMs = new Decimal(outlook.dailyUse).div(DAY);
  const { left, used } = stockAfterUse(now, countedAt, at, perMs);
  const spans = new Map<number, ReturnType<typeof cautiousUse>>();
  // A part day can hold a whole day's service, so round every period up.
  const cautious = (from: number, until: number) => {
    const length = Math.max(1, Math.ceil((until - from) / DAY));
    if (!spans.has(length)) spans.set(length, cautiousUse(history, at, length));
    return spans.get(length)!;
  };
  const dated = left.filter(row => row.kind === "use_by" && row.deadline !== null).sort(byDeadline);
  const doubt = (use: ReturnType<typeof cautiousUse>): SafeAmount["unproven"] =>
    !use || days < SURPLUS_PROVEN_DAYS || use.tested < MIN_TESTS ? "days" : use.drift > MAX_DRIFT ? "growing" : use.passed < use.tested * TARGET ? "record"
      // In simulations, very uneven use split across batches fell short too often.
      : use.uneven && dated.length > 1 ? "uneven" : null;
  // Assume cautious use falls only on use-by stock, oldest first.
  const plan = (factor: number) => {
    const batches: SafeAmount[] = [], earlier: { deadline: number; kept: InstanceType<typeof Decimal> }[] = [];
    for (const lot of dated) {
      const deadline = lot.deadline!, use = cautious(countedAt, deadline);
      let unproven = doubt(use), kept = new Decimal(0), known = !!use && Number.isFinite(use.amount);
      if (known) kept = Decimal.max(new Decimal(use!.amount).minus(used), perMs.mul(deadline - at)).mul(factor);
      for (const row of earlier) kept = kept.minus(row.kept);
      // A busy run can also start after an earlier batch expires, when that batch can no
      // longer help. Keep enough for the worst starting point, not only for one from today.
      let between = new Decimal(0);
      for (const row of [...earlier].reverse()) {
        if (row.deadline >= deadline) { between = between.plus(row.kept); continue; }
        const later = cautious(row.deadline, deadline);
        if (!later || !Number.isFinite(later.amount)) { known = false; break; }
        unproven ??= doubt(later);
        kept = Decimal.max(kept, new Decimal(later.amount).mul(factor).minus(between));
        between = between.plus(row.kept);
      }
      kept = known ? Decimal.min(lot.quantity, Decimal.max(0, kept)) : lot.quantity;
      earlier.push({ deadline, kept });
      const loss = likely.find(row => row.code === lot.code && Date.parse(row.at) === deadline);
      if (!loss) continue;
      const step = latest.unit === "EACH" ? 1 : 10;
      batches.push({
        code: lot.code, at: loss.at, stock: lot.quantity.toDecimalPlaces(6).toFixed(), leftover: loss.quantity,
        quantity: Decimal.min(lot.quantity.minus(kept), loss.quantity).div(step).floor().mul(step).toFixed(),
        unproven, passed: use?.passed ?? 0, tested: use?.tested ?? 0, record: use?.record ?? "",
      });
    }
    return batches;
  };
  const batches = plan(1);
  let previous = batches;
  for (const factor of busier) {
    const { expired } = drawOldestFirst(left, at, Infinity, perMs.mul(factor));
    previous = plan(factor).map((batch, index) => {
      const loss = expired.find(row => row.lot.code === batch.code && row.at === Date.parse(batch.at));
      const leftover = Decimal.min(previous[index].leftover, loss?.quantity ?? 0), step = latest.unit === "EACH" ? 1 : 10;
      return { ...batch, leftover: leftover.toDecimalPlaces(6).toFixed(), quantity: Decimal.min(previous[index].quantity, batch.quantity, leftover.div(step).floor().mul(step)).toFixed() };
    });
    previous.forEach(({ leftover, quantity }, index) => { (batches[index].busier ??= []).push({ leftover, quantity }); });
  }
  return batches.length ? { state: "ready", days, batches } : null;
}
