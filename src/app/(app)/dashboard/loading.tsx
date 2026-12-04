import { DashboardKpiSkeleton } from "@/components/dashboard/dashboard-kpis";

export default function DashboardLoading() {
  return <>
    <div className="app-page-heading"><h1>Dashboard</h1><p>Your inventory at a glance.</p></div>
    <DashboardKpiSkeleton />
  </>;
}
