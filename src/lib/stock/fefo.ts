import { Decimal } from "@/lib/inventory/quantities";

type Quantity = InstanceType<typeof Decimal>;
/** One batch, or the containers of a batch sharing a deadline. Times are epoch milliseconds. */
export type Lot = {
  code: string; quantity: Quantity; deadline: number | null;
  /** Only use-by and after-opening deadlines end use. Best-before is about quality. */
  kind: "use_by" | "best_before" | "none" | "unknown";
  arrivedAt: number;
};
export type Expiry = { lot: Lot; quantity: Quantity; at: number };

/** Earliest date first; stock without a date is used last. */
export function byDeadline(a: Lot, b: Lot) {
  return (a.deadline ?? Infinity) - (b.deadline ?? Infinity) || a.arrivedAt - b.arrivedAt || a.code.localeCompare(b.code);
}

/**
 * Use stock first-expired-first-out at a steady rate. Because lots are sorted,
 * one pass with a moving clock is exact: each lot is used until it is empty, its
 * use-by passes, or the period ends. There is no day-by-day simulation.
 */
export function drawOldestFirst(sorted: Lot[], from: number, until: number, perMs: Quantity) {
  const left: Lot[] = [], expired: Expiry[] = [];
  let clock = from;
  for (const lot of sorted) {
    const deadline = lot.kind === "use_by" && lot.deadline !== null ? lot.deadline : Infinity;
    const limit = Math.min(deadline, until);
    let remaining = lot.quantity;
    if (perMs.gt(0) && limit > clock) {
      const needed = remaining.div(perMs).toNumber();
      if (needed <= limit - clock) { clock += needed; continue; }
      remaining = remaining.minus(perMs.mul(limit - clock));
      clock = limit;
    }
    if (Number.isFinite(deadline) && deadline <= until) {
      expired.push({ lot, quantity: remaining, at: deadline });
      clock = Math.max(clock, deadline);
    } else left.push({ ...lot, quantity: remaining });
  }
  return { left, expired, emptyAt: left.length ? null : clock };
}

/**
 * Estimate which lots the expected use since the last count came from. Lots only
 * become available when delivered, so an empty shelf waits for the next delivery.
 */
export function drawSinceCount(lots: Lot[], countedAt: number, now: number, perMs: Quantity) {
  const arrival = (lot: Lot) => Math.max(countedAt, lot.arrivedAt);
  const waiting = [...lots].sort((a, b) => arrival(a) - arrival(b));
  const expired: Expiry[] = [];
  let left: Lot[] = [], emptyAt = countedAt, clock = countedAt, next = 0;
  do {
    while (next < waiting.length && arrival(waiting[next]) <= clock) left.push(waiting[next++]);
    const until = next < waiting.length ? Math.min(now, arrival(waiting[next])) : now;
    if (left.length) {
      const step = drawOldestFirst(left.sort(byDeadline), clock, until, perMs);
      expired.push(...step.expired);
      left = step.left;
      emptyAt = step.emptyAt ?? emptyAt;
    }
    clock = until;
  } while (clock < now);
  left = [...left, ...waiting.slice(next)].sort(byDeadline);
  return { left, expired, emptyAt: left.length ? null : emptyAt };
}
