import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { currentUser } from "@/lib/organisations";
import { getDashboardSummary } from "@/lib/dashboard/summary";
import { DashboardSkeleton } from "@/components/dashboard/dashboard-skeleton";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { guardPage } from "@/lib/inventory/page-guard";

export const metadata: Metadata = { title: "Dashboard" };

async function KitchenToday() {
  const dashboard = await getDashboardSummary();
  if (!dashboard) redirect("/auth/sign-in");
  return <DashboardView dashboard={dashboard} />;
}

export default async function DashboardPage() {
  await connection();
  await guardPage("dashboard");
  const user = await currentUser();
  if (!user) redirect("/auth/sign-in");
  if (user.emailVerified !== true) redirect("/auth/verify-email");
  return <>
    <div className="app-page-heading"><h1>Dashboard</h1><p>What your kitchen needs today, and the two weeks ahead.</p></div>
    <Suspense fallback={<DashboardSkeleton />}><KitchenToday /></Suspense>
  </>;
}
