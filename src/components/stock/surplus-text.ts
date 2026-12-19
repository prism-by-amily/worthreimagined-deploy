import { deadlineDay } from "@/lib/stock/outlook-list";
import { SURPLUS_PREVIEW_DAYS, SURPLUS_PROVEN_DAYS, type SafeAmount } from "@/lib/stock/surplus";
import type { ActionKind } from "@/lib/expiry/actions";
import { atLevel, busyLevels, holdsUntil, nextToPlan, spare, type BusyLevel, type Notice, type SurplusGroup, type SurplusItem } from "@/lib/stock/surplus-list";
import { outlookAmount } from "./consumption-format";

export const groupText: Record<SurplusGroup, { tile: string; title: string; hint: string }> = {
  give: { tile: "Safe to give away", title: "Safe to give away", hint: "Your kitchen shouldn’t need this, even on busier days than usual." },
  watch: { tile: "May be left over", title: "May be left over", hint: "Not certain enough to give away. Use these first." },
  count: { tile: "Count first", title: "Count first", hint: "The last count is over 2 days old, so a fresh one is needed." },
  learning: { tile: "Still learning", title: "Still learning", hint: `Amounts start after ${SURPLUS_PREVIEW_DAYS} days of regular counts.` },
  used: { tile: "Used in time", title: "Used in time if you’re this busy", hint: "Nothing should be left at this level of trade." },
};
export const busyText = (level: BusyLevel) => level === 0 ? "As usual" : `${busyLevels[level]}% busier`;

export const doubtText: Record<NonNullable<SafeAmount["unproven"]>, { short: string; long: string }> = {
  days: { short: `Needs ${SURPLUS_PROVEN_DAYS} days of counts`, long: `It needs ${SURPLUS_PROVEN_DAYS} days of regular counts before an amount can be relied on.` },
  record: { short: "Past limits missed too often", long: "Its limits missed too often when past weeks were replayed." },
  growing: { short: "Use keeps growing", long: "You keep using more of it, so past counts are a poor guide." },
  uneven: { short: "Use is too uneven", long: "Use varies too much to split safely between several batches." },
};
/** Why nothing is offered although some may be left over. */
export function doubt(item: SurplusItem) {
  const unproven = item.batches.map(batch => batch.safe?.unproven).find(Boolean);
  return unproven ? doubtText[unproven] : { short: "A busy spell could use it", long: "On busier days than usual, the kitchen could use it all." };
}

export const planText: Record<ActionKind, string> = { USE_FIRST: "to be used first", REDISTRIBUTE: "for redistribution", TRANSFER: "for transfer", PREPARE: "for preparation", FREEZE: "for freezing", REVIEW: "for review", DISPOSE: "for disposal" };
export const days = (value: number) => { const text = Number(value.toFixed(1)); return `${text} ${text === 1 ? "day" : "days"}`; };
export function daysAgo(at: string, asOf: string) {
  const count = Math.floor((Date.parse(asOf) - Date.parse(at)) / 86_400_000);
  return count < 1 ? "in the last day" : `${count} ${count === 1 ? "day" : "days"} ago`;
}

export function noticeText({ kind, item }: Notice, level: BusyLevel, asOf: string, timeZone: string): { title: string; text: string } {
  const now = atLevel(item, level), left = outlookAmount(now.leftover, item.unit);
  switch (kind) {
    case "first": { const batch = nextToPlan(item, level)!; return { title: `Plan ${item.name} first`, text: `${outlookAmount(spare(batch, level), item.unit)} is spare, with a use-by of ${deadlineDay(batch.at, timeZone)}.` }; }
    case "sturdy": { const most = holdsUntil(item)!; return { title: `Surest to be spare: ${item.name}`, text: `${outlookAmount(atLevel(item, most).spare, item.unit)} would still be spare if you were ${busyLevels[most]}% busier.` }; }
    case "count": return { title: `Count ${item.name} next`, text: `Last counted ${daysAgo(item.checkedAt, asOf)}. About ${left} may be left over.` };
    case "growing": return { title: `${item.name}: use keeps growing`, text: `About ${left} may be left, but none is offered while use is rising.` };
    case "learning": return { title: `Still learning ${item.name}`, text: `${days(Math.max(1, SURPLUS_PREVIEW_DAYS - item.days))} more of counts before a first amount.` };
  }
}
