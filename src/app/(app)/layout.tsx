import { Suspense, type ReactNode } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { currentUser } from "@/lib/organisations";
import { homePath } from "@/lib/accounts/input";
import { profileFor } from "@/lib/accounts/profile";
import { AppShell } from "@/components/app-shell/app-shell";
import { AppShellSkeleton } from "@/components/app-shell/app-shell-skeleton";
import { getInventoryBootstrap } from "@/lib/inventory/context";
import { SIDEBAR_COOKIE } from "@/lib/app-navigation";

async function AuthenticatedShell({ sidebarExpanded, children }: { sidebarExpanded: boolean; children: ReactNode }) {
  await connection();
  const user = await currentUser();
  if (!user) redirect("/auth/sign-in");
  if (user.emailVerified !== true) redirect("/auth/verify-email");
  // The restaurant app is for organisation accounts only. Recipients go to
  // Available food; accounts without a type finish set-up first.
  const profile = await profileFor(user.id);
  if (profile?.kind !== "ORGANISATION") redirect(homePath({ signedIn: true, verified: true, kind: profile?.kind ?? null }));
  // A login a manager created starts with a temporary password; replace it first.
  if (profile.passwordChangeRequired) redirect("/change-password");
  const bootstrap = await getInventoryBootstrap(user.id);
  // Pass display data only; never serialize credentials or the session object.
  return <AppShell user={{ name: user.name ?? null, email: user.email }} bootstrap={bootstrap} sidebarExpanded={sidebarExpanded}>{children}</AppShell>;
}

export default async function AppLayout({ children }: { children: ReactNode }) {
  // Read first, so the placeholder menu has the same width as the real one.
  const sidebarExpanded = (await cookies()).get(SIDEBAR_COOKIE)?.value === "expanded";
  return <Suspense fallback={<AppShellSkeleton expanded={sidebarExpanded} />}><AuthenticatedShell sidebarExpanded={sidebarExpanded}>{children}</AuthenticatedShell></Suspense>;
}
