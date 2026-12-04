import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { currentUser } from "@/lib/organisations";
import { AppShell } from "@/components/app-shell/app-shell";
import { WhiskLoader } from "@/components/whisk-loader";
import { getInventoryBootstrap } from "@/lib/inventory/context";

async function AuthenticatedShell({ children }: { children: ReactNode }) {
  await connection();
  const user = await currentUser();
  if (!user) redirect("/auth/sign-in");
  const bootstrap = await getInventoryBootstrap(user.id);
  // Pass display data only; never serialize credentials or the session object.
  return <AppShell user={{ name: user.name ?? null, email: user.email }} bootstrap={bootstrap}>{children}</AppShell>;
}

export default function AppLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<main id="main" className="whisk-loading-screen"><WhiskLoader large label="Opening your workspace…" /></main>}><AuthenticatedShell>{children}</AuthenticatedShell></Suspense>;
}
