import { productAllergensHref } from "@/lib/allergens/allergens";
import { batches, nextSteps, type Attention, type CountsDue } from "@/lib/dashboard/horizon";

/** Jobs that are waiting now. Nothing is stored: a line goes when its job is done, not when it is read. */
export type Notice = { kind: "expired" | "use-by" | "allergens" | "approval" | "plan" | "count" | "quality" | "undated"; urgent: boolean; title: string; detail: string; href: string };
export type Notifications = { items: Notice[]; missing: string[]; refreshAt: string };

export type DateReminders = Attention & { useByToday: number; useByTomorrow: number };
export type WaitingApprovals = { count: number; oldest: string | null };
export type LatePlans = { count: number; first: { product: string; code: string; dueAt: string } | null };
/** Products whose planned food can't be offered until someone reads a label. */
export type HeldAllergens = { count: number; first: { id: string; product: string } | null };
/** Undefined means the person's role doesn't include it. Null means it couldn't be loaded, which is never "nothing to do". */
export type NoticeSources = { dates?: DateReminders | null; approvals?: WaitingApprovals | null; plans?: LatePlans | null; allergens?: HeldAllergens | null; counts: CountsDue | null };

function when(value: string, asOf: string, timeZone: string) {
  const text = (at: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone, ...options }).format(new Date(at));
  const day = (at: string) => text(at, { weekday: "short", day: "numeric", month: "short" });
  const time = text(value, { hour: "2-digit", minute: "2-digit" });
  return day(value) === day(asOf) ? `today at ${time}` : `${day(value)} at ${time}`;
}

function dueByUseBy({ useByToday: today, useByTomorrow: tomorrow }: DateReminders): Notice | null {
  if (!today && !tomorrow) return null;
  const count = today || tomorrow;
  return {
    kind: "use-by", urgent: today > 0,
    title: `${batches(count)} ${count === 1 ? "reaches its" : "reach their"} use-by date ${today ? "today" : "tomorrow"}`,
    detail: today && tomorrow ? `${tomorrow} more tomorrow. Use or plan ${count + tomorrow === 1 ? "it" : "them"} first.` : `Use or plan ${count === 1 ? "it" : "them"} first.`,
    href: `/expiry-management?view=${tomorrow ? "three-days" : "today"}&dateType=use-by`,
  };
}

/** Safety first, then what other people are waiting for, then today's work, then tidying up. */
export function buildNotices({ dates, approvals, plans, allergens, counts }: NoticeSources, asOf: string, timeZone: string): Pick<Notifications, "items" | "missing"> {
  // The same words and links as "What to do next" on the dashboard.
  const steps = nextSteps(dates ?? null, counts, 0);
  const step = (kind: "expired" | "count" | "quality" | "undated"): Notice | null => {
    const found = steps.find((item) => item.kind === kind);
    return found ? { kind, urgent: kind === "expired", title: found.title, detail: found.detail, href: found.href } : null;
  };
  const approval: Notice | null = approvals?.count ? {
    kind: "approval", urgent: false,
    title: approvals.count === 1 ? "Approve a stock check" : `Approve ${approvals.count} stock checks`,
    detail: approvals.oldest ? `${approvals.count === 1 ? "Submitted" : "Oldest submitted"} ${when(approvals.oldest, asOf, timeZone)}.` : "Submitted counts are waiting for you.",
    href: "/stock-reconciliation",
  } : null;
  const label: Notice | null = allergens?.first ? {
    kind: "allergens", urgent: false,
    title: allergens.count === 1 ? `Check the allergens in ${allergens.first.product}` : `Check allergens on ${allergens.count} products`,
    detail: allergens.count === 1 ? "It’s planned for redistribution and can’t be offered until then." : "They’re planned for redistribution and can’t be offered until then.",
    href: allergens.count === 1 ? productAllergensHref(allergens.first.id) : "/allergens",
  } : null;
  const plan: Notice | null = plans?.first ? {
    kind: "plan", urgent: false,
    title: plans.count === 1 ? "Finish an overdue plan" : `Finish ${plans.count} overdue plans`,
    detail: `${plans.count === 1 ? "" : "Start with "}${plans.first.product}, due ${when(plans.first.dueAt, asOf, timeZone)}.`,
    href: `/expiry-management?${new URLSearchParams({ q: plans.first.code })}`,
  } : null;
  return {
    items: [step("expired"), dates ? dueByUseBy(dates) : null, label, approval, plan, step("count"), step("quality"), step("undated")].filter((item) => item !== null),
    missing: [dates === null && "date reminders", allergens === null && "allergen checks", approvals === null && "waiting approvals", plans === null && "expiry plans", counts === null && "today’s counts"].filter((name) => name !== false),
  };
}
