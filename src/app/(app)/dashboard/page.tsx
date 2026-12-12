import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { currentUser } from "@/lib/organisations";
import { getDashboardSummary } from "@/lib/dashboard/summary";
import { DashboardKpiGrid, DashboardKpiSkeleton } from "@/components/dashboard/dashboard-kpis";

export const metadata: Metadata = { title: "Dashboard" };

async function DashboardStatistics() {
  const summary = await getDashboardSummary();
  if (!summary) redirect("/auth/sign-in");
  return <DashboardKpiGrid summary={summary} />;
}

export default async function DashboardPage() {
  await connection();
  const user = await currentUser();
  if (!user) redirect("/auth/sign-in");
  if (user.emailVerified !== true) redirect("/auth/verify-email");
  return <>
    <div className="app-page-heading"><h1>Dashboard</h1><p>Your inventory at a glance.</p></div>
    <Suspense fallback={<DashboardKpiSkeleton />}><DashboardStatistics /></Suspense>
  </>;
}
