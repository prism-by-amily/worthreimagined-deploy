import Link from "next/link";
import { ArrowRight, BadgeCheck, BrainCircuit, CalendarX2, Check, ChevronRight, CircleHelp, ClipboardCheck, Package, TriangleAlert, Wallet } from "lucide-react";
import { getDashboardCardContent } from "@/lib/dashboard/presentation";
import { dayTotal, horizonHeadline, nextSteps, type NextStep } from "@/lib/dashboard/horizon";
import type { Dashboard, DashboardMetricKey } from "@/lib/dashboard/types";
import { ExpiryRefresh } from "@/components/expiry/expiry-refresh";
import { FoodHorizon } from "./food-horizon";
import styles from "./dashboard.module.css";

const icons: Record<NextStep["kind"], typeof Check> = { expired: CalendarX2, count: ClipboardCheck, surplus: BrainCircuit, quality: BadgeCheck, undated: CircleHelp };
const facts = [
  { key: "inventoryValue", title: "Stock value", icon: Wallet, href: "/inventory" },
  { key: "totalStockBatches", title: "Batches in stock", icon: Package, href: "/inventory" },
  { key: "predictedSurplus", title: "Likely to be left over", icon: BrainCircuit, href: "/surplus-intelligence" },
] satisfies { key: DashboardMetricKey; title: string; icon: typeof Check; href: string }[];

function Opening({ title, detail, action }: { title: string; detail: string; action: string }) {
  return <section className={styles.horizon} data-quiet="" aria-labelledby="horizon-title"><div className={styles.say}>
    <h2 id="horizon-title">{title}</h2><p>{detail}</p><Link href="/inventory">{action}<ArrowRight size={16} aria-hidden="true" /></Link>
  </div></section>;
}

export function DashboardView({ dashboard }: { dashboard: Dashboard }) {
  const { horizon, attention, counts, totalStockBatches: stock, predictedSurplus: surplus, asOf, refreshAt } = dashboard;
  if (!horizon || !asOf || !refreshAt || dashboard.scope.state !== "verified") return <div className={styles.page}>
    <Opening title="Choose a restaurant to begin" detail="Pick one in the header, or add your first restaurant in Inventory." action="Go to Inventory" />
  </div>;

  const steps = nextSteps(attention, counts, surplus.state === "ready" ? surplus.value : 0);
  const missing = [!attention && "date reminders", !counts && "today’s counts"].filter(Boolean).join(" and ");
  const empty = stock.state === "empty" && !steps.length;
  const headline = horizonHeadline(horizon), quiet = horizon.days.every((day) => dayTotal(day) === 0);
  const updated = new Intl.DateTimeFormat("en-GB", { timeZone: dashboard.scope.timeZone, hour: "2-digit", minute: "2-digit" }).format(new Date(asOf));

  return <div className={styles.page}>
    {empty ? <Opening title="No stock recorded yet" detail="Register a delivery or upload a spreadsheet. Every date will then appear here, two weeks ahead." action="Add stock in Inventory" />
      : <section className={styles.horizon} data-quiet={quiet ? "" : undefined} aria-labelledby="horizon-title">
        <div className={styles.say}><h2 id="horizon-title">{headline.title}</h2><p>{headline.detail}</p></div>
        {!quiet && <FoodHorizon days={horizon.days} />}
      </section>}
    {!empty && <div className={styles.below}>
      <section className={styles.facts} aria-labelledby="facts-title">
        <h2 id="facts-title" className="sr-only">Your stock now</h2>
        <ul className={styles.cards}>{facts.map(({ key, title, icon: Icon, href }) => { const { description, display } = getDashboardCardContent(dashboard, key); const known = display.state === "ready" || display.state === "empty", metric = dashboard[key], quality = "quality" in metric ? metric.quality : "verified"; return <li key={key}><Link href={href}>
          <span className={styles.icon}><Icon size={19} strokeWidth={1.8} aria-hidden="true" /></span><span>{title}</span><ChevronRight size={17} aria-hidden="true" />
          <strong data-known={known}>{known ? display.value : display.state === "unavailable" ? display.label : "Couldn’t load"}</strong>
          <small>{display.state === "error" ? "Refresh to try again." : display.state === "unavailable" && key === "predictedSurplus" ? "Needs a few stock checks first" : description}{key === "inventoryValue" && quality !== "verified" ? ". Some amounts are estimates." : ""}</small>
        </Link></li>; })}</ul>
      </section>
      <section className={styles.next} aria-labelledby="next-title">
        <h2 id="next-title">What to do next</h2>
        {steps.length > 0 && <ol>{steps.map(({ kind, title, detail, href }) => { const Icon = icons[kind]; return <li key={kind}><Link href={href} data-kind={kind}>
          <span className={styles.icon}><Icon size={19} strokeWidth={1.8} aria-hidden="true" /></span><span><strong>{title}</strong><small>{detail}</small></span><ChevronRight size={17} aria-hidden="true" />
        </Link></li>; })}</ol>}
        {!steps.length && !missing && <p className={styles.clear}><span className={styles.icon}><Check size={19} aria-hidden="true" /></span>You’re up to date. Nothing needs attention right now.</p>}
        {missing && <p className={styles.missing} role="status"><TriangleAlert size={16} aria-hidden="true" />We couldn’t load {missing}. Refresh to try again.</p>}
      </section>
    </div>}
    <div className={styles.foot}><p>Updated at {updated}</p><ExpiryRefresh asOf={asOf} refreshAt={refreshAt} /></div>
  </div>;
}

export function DashboardSkeleton() {
  return <div className={styles.page} aria-busy="true">
    <p className="sr-only" role="status">Loading your dashboard…</p>
    <div className={styles.horizon} data-loading="" aria-hidden="true" />
    <div className={styles.below} aria-hidden="true"><ul className={styles.cards}>{facts.map(({ key }) => <li key={key} data-loading="" />)}</ul><div className={styles.next} data-loading="" /></div>
  </div>;
}
