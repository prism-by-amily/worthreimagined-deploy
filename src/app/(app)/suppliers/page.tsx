import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { ExpectedDeliveries } from "@/components/suppliers/expected-deliveries";
import { SupplierList } from "@/components/suppliers/supplier-list";
import { SuppliersFrame } from "@/components/suppliers/suppliers-frame";
import { activeContext } from "@/lib/inventory/context";
import { InventoryError, missingInventorySchema } from "@/lib/inventory/errors";
import { guardPage } from "@/lib/inventory/page-guard";
import { listExpected } from "@/lib/suppliers/expected-service";
import { listSuppliers } from "@/lib/suppliers/service";
import { supplierSearch, type SupplierSearch } from "@/lib/suppliers/suppliers";

export const metadata: Metadata = { title: "Suppliers" };

async function load(search: SupplierSearch) {
  try {
    const context = await activeContext("catalogue");
    const [listing, expected] = await Promise.all([listSuppliers(context, search), listExpected(context)]);
    return { state: "ready" as const, listing, expected, now: new Date().toISOString() };
  } catch (error) {
    if (error instanceof InventoryError && error.status === 401) redirect("/auth/sign-in");
    if (error instanceof InventoryError && error.status === 403 && error.fields.email === "EMAIL_NOT_VERIFIED") redirect("/auth/verify-email");
    const unavailable = missingInventorySchema(error);
    if (!unavailable && !(error instanceof InventoryError && [404, 409].includes(error.status))) throw error;
    return { state: unavailable ? "unavailable" as const : "unselected" as const };
  }
}

export default async function SuppliersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  await guardPage("catalogue");
  const loaded = await load(supplierSearch(await searchParams));
  if (loaded.state === "ready") {
    const { listing, expected, now } = loaded;
    return <SuppliersFrame>
      <ExpectedDeliveries key={`expected/${listing.locationId}`} items={expected} locationId={listing.locationId} locationName={listing.locationName} timeZone={listing.timeZone} now={now} />
      <SupplierList key={listing.locationId} listing={listing} />
    </SuppliersFrame>;
  }
  const unavailable = loaded.state === "unavailable";
  return <SuppliersFrame><section className="app-error-panel"><h2>{unavailable ? "Suppliers are not available yet" : "Choose a restaurant"}</h2><p>{unavailable ? "The database needs its latest update for this environment." : "Select a restaurant in the header to see who delivers there."}</p></section></SuppliersFrame>;
}
