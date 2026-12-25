import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { ExpiryFrame } from "@/components/expiry/expiry-frame";
import { ExpiryWorkspace } from "@/components/expiry/expiry-workspace";
import { activeContext } from "@/lib/inventory/context";
import { guardPage } from "@/lib/inventory/page-guard";
import { InventoryError, missingInventorySchema } from "@/lib/inventory/errors";
import { listExpiries } from "@/lib/expiry/list";
import { expirySearch, suggestedGiveaway, type ExpirySearch } from "@/lib/expiry/presentation";

export const metadata: Metadata = { title: "Expiry Management" };

async function loadExpiries(search: ExpirySearch) {
  try {
    const context = await activeContext("expiry");
    return { state: "ready" as const, listing: await listExpiries(context, search) };
  } catch (error) {
    if (error instanceof InventoryError && error.status === 401) redirect("/auth/sign-in");
    if (error instanceof InventoryError && error.status === 403 && error.fields.email === "EMAIL_NOT_VERIFIED") redirect("/auth/verify-email");
    if (missingInventorySchema(error)) return { state: "unavailable" as const };
    if (error instanceof InventoryError && [404, 409].includes(error.status)) return { state: "unselected" as const };
    throw error;
  }
}

export default async function ExpiryManagementPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  await guardPage("expiry");
  const params = await searchParams;
  const result = await loadExpiries(expirySearch(params));
  if (result.state === "ready") return <ExpiryWorkspace listing={result.listing} give={suggestedGiveaway(params)} />;
  return <ExpiryFrame>
    {result.state === "unavailable" ? <section className="app-error-panel"><h2>Stock dates are not available yet</h2><p>Inventory database setup has not been activated for this environment.</p></section>
      : <section className="app-error-panel"><h2>Choose a restaurant</h2><p>Select a restaurant in the header to see its stock dates. If you have no restaurants yet, use Add stock to set one up.</p></section>}
  </ExpiryFrame>;
}
