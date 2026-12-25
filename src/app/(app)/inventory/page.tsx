import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { InventoryList } from "@/components/inventory/inventory-list";
import { activeContext, blockedByRole } from "@/lib/inventory/context";
import { StaffDeliveries } from "@/components/inventory/staff-deliveries";
import { InventoryError, missingInventorySchema } from "@/lib/inventory/errors";
import { listInventory } from "@/lib/inventory/list";
import { inventorySearch, type InventorySearch } from "@/lib/inventory/listing";

export const metadata: Metadata = { title: "Inventory" };

async function loadInventory(search: InventorySearch) {
  try {
    const context = await activeContext("inventory");
    const listing = await listInventory(context, search);
    return { state: "ready" as const, listing, locationId: context.locationId };
  } catch (error) {
    // Staff register deliveries here but never see stock levels.
    if (blockedByRole(error)) return { state: "deliveries" as const };
    if (error instanceof InventoryError && error.status === 401) redirect("/auth/sign-in");
    if (error instanceof InventoryError && error.status === 403 && error.fields.email === "EMAIL_NOT_VERIFIED") redirect("/auth/verify-email");
    if (missingInventorySchema(error)) return { state: "unavailable" as const };
    if (error instanceof InventoryError && [404, 409].includes(error.status)) return { state: "unselected" as const };
    throw error;
  }
}

export default async function InventoryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const result = await loadInventory(inventorySearch(await searchParams));
  if (result.state === "deliveries") return <><div className="app-page-heading"><h1>Deliveries</h1><p>Register what arrives, so each delivery gets its own use-by date and labels.</p></div><StaffDeliveries /></>;
  return <><div className="app-page-heading"><h1>Inventory</h1><p>Your registered stock, with product details and a history of each delivery.</p></div>
    {result.state === "ready" ? <InventoryList key={`${result.locationId}-${result.listing.search.q}-${result.listing.search.filter}-${result.listing.search.page}`} listing={result.listing} />
      : result.state === "unavailable" ? <section className="app-error-panel"><h2>Inventory is not available yet</h2><p>Inventory database setup has not been activated for this environment.</p></section>
      : <section className="app-error-panel"><h2>Choose a restaurant</h2><p>Select a restaurant in the header to see its registered stock. If you have no restaurants yet, use Add stock to set one up.</p></section>}
  </>;
}
