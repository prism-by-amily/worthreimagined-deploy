import { AlarmClock, BrainCircuit, CalendarClock, Package, TrendingDown, Wallet } from "lucide-react";
import { getDashboardCardContent } from "@/lib/dashboard/presentation";
import type { DashboardMetricKey, DashboardSummary } from "@/lib/dashboard/types";
import { KpiCard } from "./kpi-card";
import styles from "./dashboard-kpis.module.css";

const definitions = [
  { key: "totalStockBatches", title: "Total stock batches", icon: Package },
  { key: "expiringSoon", title: "Expiring soon", icon: CalendarClock },
  { key: "urgentExpiries", title: "Urgent expiries", icon: AlarmClock },
  { key: "inventoryValue", title: "Inventory value", icon: Wallet },
  { key: "stockAtRisk", title: "Stock at risk", icon: TrendingDown },
  { key: "predictedSurplus", title: "Predicted surplus", icon: BrainCircuit },
] satisfies { key: DashboardMetricKey; title: string; icon: typeof Package }[];

const destinations: Partial<Record<DashboardMetricKey, string>> = { totalStockBatches: "/inventory", predictedSurplus: "/surplus-intelligence" };

const availabilityNote = "Inventory summaries will appear when stock data is available for your restaurant location.";

export function DashboardKpiGrid({ summary }: { summary: DashboardSummary }) {
  return <section className={styles.section} aria-labelledby="inventory-overview-title">
    <h2 id="inventory-overview-title" className="sr-only">Inventory overview</h2>
    <ul className={styles.grid}>
      {definitions.map(({ key, title, icon }) => <li key={key}><KpiCard id={`kpi-${key}`} title={title} icon={icon} href={destinations[key]} {...getDashboardCardContent(summary, key)} /></li>)}
    </ul>
    <p className={summary.scope.state === "unselected" ? styles.note : `${styles.note} ${styles.noteSkeleton}`} aria-hidden={summary.scope.state !== "unselected"}>{availabilityNote}</p>
  </section>;
}

export function DashboardKpiSkeleton() {
  return <section className={styles.section} aria-label="Inventory overview" aria-busy="true">
    <p className="sr-only" role="status">Loading inventory overview…</p>
    <ul className={styles.grid}>
      {definitions.map(({ key, title, icon }) => <li key={key}><KpiCard id={`kpi-loading-${key}`} title={title} icon={icon} description="" display={{ state: "loading" }} /></li>)}
    </ul>
    <p className={`${styles.note} ${styles.noteSkeleton}`} aria-hidden="true">{availabilityNote}</p>
  </section>;
}
