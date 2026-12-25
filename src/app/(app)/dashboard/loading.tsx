import { DashboardSkeleton } from "@/components/dashboard/dashboard-skeleton";

export default function DashboardLoading() {
  return <>
    <div className="app-page-heading"><h1>Dashboard</h1><p>What your kitchen needs today, and the two weeks ahead.</p></div>
    <DashboardSkeleton />
  </>;
}
