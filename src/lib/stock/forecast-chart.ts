import { Decimal } from "@/lib/inventory/quantities";

/** Stock now, falling with steady use and dropping when a batch passes its use-by unused. */
export type ForecastChartInput = { stock: string; dailyUse: string; losses: { quantity: string; at: string }[]; runsOutAt: string | null; startAt: string; endAt: string };

const DAY = 86_400_000;

function pointAt(input: ForecastChartInput, time: number, beforeLoss = false) {
  const start = Date.parse(input.startAt), end = Date.parse(input.endAt);
  const perMs = new Decimal(input.dailyUse).div(DAY);
  let balance = new Decimal(input.stock).minus(perMs.mul(time - start));
  for (const loss of input.losses) if (beforeLoss ? Date.parse(loss.at) < time : Date.parse(loss.at) <= time) balance = balance.minus(loss.quantity);
  // Dates carry whole milliseconds, so the empty moment can miss zero by a hair.
  balance = (balance.abs().lte(perMs.plus("0.00001")) ? new Decimal(0) : balance).toDecimalPlaces(6);
  return {
    fraction: end > start ? (time - start) / (end - start) : 0, at: new Date(time).toISOString(),
    remaining: Decimal.max(0, balance).toFixed(), shortage: Decimal.max(0, balance.negated()).toFixed(),
  };
}

/** Evaluate the forecast path. Negative balance is unmet demand, not stock. */
export function forecastChartPoint(input: ForecastChartInput, position: number) {
  const fraction = Number.isFinite(position) ? Math.min(1, Math.max(0, position)) : 0;
  const start = Date.parse(input.startAt), end = Date.parse(input.endAt);
  return { ...pointAt(input, Math.round(start + (end - start) * fraction)), fraction };
}

export function forecastRunOut(input: ForecastChartInput) {
  if (!input.runsOutAt || Date.parse(input.runsOutAt) > Date.parse(input.endAt)) return null;
  // Stock that may already have run out is empty from the start of the chart.
  return { ...pointAt(input, Math.max(Date.parse(input.startAt), Date.parse(input.runsOutAt))), remaining: "0", shortage: "0" };
}

/** Corners of the stock line: the start, both sides of each expiry, then empty or the period end. */
export function forecastChartPath(input: ForecastChartInput) {
  const start = Date.parse(input.startAt), runOut = forecastRunOut(input);
  const stop = runOut ? Date.parse(runOut.at) : Date.parse(input.endAt);
  const drops = [...new Set(input.losses.map(loss => Date.parse(loss.at)))].filter(at => at > start && at <= stop).sort((a, b) => a - b);
  return [pointAt(input, start), ...drops.flatMap(at => [pointAt(input, at, true), pointAt(input, at)]), runOut ?? pointAt(input, stop)]
    .map(({ fraction, remaining }) => ({ fraction, remaining }));
}
