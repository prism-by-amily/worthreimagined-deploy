import { Temporal } from "@js-temporal/polyfill";

/** How far ahead the dashboard looks, counting today. */
export const HORIZON_DAYS = 14;
const ITEMS_PER_DAY = 4;

/** A usable batch and the moment it stops being usable or past its best. */
export type DatedBatch = { code: string; name: string; kind: "use_by" | "best_before"; opened: boolean; at: Date };
export type HorizonItem = Omit<DatedBatch, "at">;
export type HorizonDay = { date: string; weekday: string; day: string; label: string; useBy: number; bestBefore: number; items: HorizonItem[] };
/** `later` counts batches dated after the last day shown. */
export type Horizon = { days: HorizonDay[]; later: number };

export const dayTotal = (day: Pick<HorizonDay, "useBy" | "bestBefore">) => day.useBy + day.bestBefore;
const plural = (count: number, one: string, many: string) => `${new Intl.NumberFormat("en-GB").format(count)} ${count === 1 ? one : many}`;
export const batches = (count: number) => plural(count, "batch", "batches");

export function buildHorizon(rows: DatedBatch[], asOf: string, timeZone: string): Horizon {
  const today = Temporal.Instant.from(asOf).toZonedDateTimeISO(timeZone).toPlainDate();
  const groups = Array.from({ length: HORIZON_DAYS }, () => [] as DatedBatch[]);
  let later = 0;
  for (const row of rows) {
    // A printed date ends at the next local midnight, so step back into the day it belongs to.
    const date = Temporal.Instant.fromEpochMilliseconds(row.at.getTime() - 1).toZonedDateTimeISO(timeZone).toPlainDate();
    const ahead = today.until(date, { largestUnit: "days" }).days;
    if (ahead >= HORIZON_DAYS) later++; else if (ahead >= 0) groups[ahead].push(row);
  }
  return { later, days: groups.map((group, index) => {
    const date = today.add({ days: index }), text = (options: Intl.DateTimeFormatOptions) => date.toLocaleString("en-GB", options);
    const useBy = group.filter((row) => row.kind === "use_by").length;
    return {
      date: date.toString(), weekday: index ? text({ weekday: "short" }) : "Today", day: String(date.day),
      label: index === 0 ? "Today" : index === 1 ? "Tomorrow" : text({ weekday: "long", day: "numeric", month: "long" }),
      useBy, bestBefore: group.length - useBy,
      // Safety dates come before quality dates.
      items: [...group].sort((a, b) => Number(a.kind === "best_before") - Number(b.kind === "best_before") || a.name.localeCompare(b.name, "en-GB")).slice(0, ITEMS_PER_DAY)
        .map(({ code, name, kind, opened }) => ({ code, name, kind, opened })),
    };
  }) };
}

/** The one sentence someone should take away, then a line of context. */
export function horizonHeadline({ days, later }: Horizon): { title: string; detail: string } {
  const reach = (count: number) => `${batches(count)} ${count === 1 ? "reaches its" : "reach their"} date`;
  const today = dayTotal(days[0]), next = days.findIndex((day) => dayTotal(day) > 0);
  if (next < 0) return { title: "Nothing reaches its date in the next two weeks", detail: later ? `${batches(later)} ${later === 1 ? "has a" : "have"} later ${later === 1 ? "date" : "dates"}.` : "No batch in stock has a date coming up." };
  if (today) {
    const soon = days.slice(1, 4).reduce((sum, day) => sum + dayTotal(day), 0);
    return { title: `${reach(today)} today`, detail: soon ? `${plural(soon, "more follows", "more follow")} in the next 3 days.` : "Nothing else is due in the next 3 days." };
  }
  return { title: `${reach(dayTotal(days[next]))} ${next === 1 ? "tomorrow" : `on ${days[next].label}`}`, detail: "Nothing is due today." };
}

/** The Expiry Management list that contains this day. */
export function dayHref(index: number) {
  return `/expiry-management?view=${index === 0 ? "today" : index <= 3 ? "three-days" : index <= 7 ? "week" : "month"}`;
}

export type Attention = { pastUseBy: number; pastBestBefore: number; undated: number };
export type CountsDue = { due: number; urgent: number };
export type NextStep = { kind: "expired" | "count" | "surplus" | "undated" | "quality"; title: string; detail: string; href: string };

/** Safety first, then today's work, then tidying up. Null means it couldn't be loaded, which is never "nothing to do". */
export function nextSteps(attention: Attention | null, counts: CountsDue | null, surplus: number): NextStep[] {
  const steps: NextStep[] = [];
  if (attention?.pastUseBy) steps.push({ kind: "expired", title: `Take ${batches(attention.pastUseBy)} out of use`, detail: "Past the use-by date, so not safe to serve.", href: "/expiry-management?view=expired" });
  if (counts?.due) steps.push({ kind: "count", title: `Count ${plural(counts.due, "ingredient", "ingredients")}`, detail: counts.urgent ? `${counts.urgent} may run out or go to waste, so start there.` : "Due for a check today. Counts keep the forecast accurate.", href: "/stock-reconciliation" });
  if (surplus) steps.push({ kind: "surplus", title: `Plan for ${batches(surplus)} likely to be left over`, detail: "Estimated from your recent stock checks.", href: "/surplus-intelligence" });
  if (attention?.pastBestBefore) steps.push({ kind: "quality", title: `Check the quality of ${batches(attention.pastBestBefore)}`, detail: "Past best-before, but may still be good to use.", href: "/expiry-management?view=review" });
  if (attention?.undated) steps.push({ kind: "undated", title: `Check the dates on ${batches(attention.undated)}`, detail: "No date is recorded, so we can’t warn you in time.", href: "/expiry-management?view=unknown" });
  return steps;
}
