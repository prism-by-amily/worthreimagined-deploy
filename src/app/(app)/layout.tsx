import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { currentUser } from "@/lib/organisations";
import { AppShell } from "@/components/app-shell/app-shell";
import { PrismLoadingScreen } from "@/components/prism-loader";
import { getInventoryBootstrap } from "@/lib/inventory/context";

async function AuthenticatedShell({ children }: { children: ReactNode }) {
  await connection();
  const user = await currentUser();
  if (!user) redirect("/auth/sign-in");
  if (user.emailVerified !== true) redirect("/auth/verify-email");
  const bootstrap = await getInventoryBootstrap(user.id);
  // Pass display data only; never serialize credentials or the session object.
  return <AppShell user={{ name: user.name ?? null, email: user.email }} bootstrap={bootstrap}>{children}</AppShell>;
}

export default function AppLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PrismLoadingScreen label="Opening your workspace…" />}><AuthenticatedShell>{children}</AuthenticatedShell></Suspense>;
}
