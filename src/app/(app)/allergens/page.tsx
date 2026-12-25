import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AllergenList } from "@/components/allergens/allergen-list";
import { AllergensFrame } from "@/components/allergens/allergens-frame";
import { allergenSearch, type AllergenSearch } from "@/lib/allergens/allergens";
import { listProductAllergens } from "@/lib/allergens/service";
import { activeContext } from "@/lib/inventory/context";
import { InventoryError, missingInventorySchema } from "@/lib/inventory/errors";
import { guardPage } from "@/lib/inventory/page-guard";

export const metadata: Metadata = { title: "Allergens" };

async function load(search: AllergenSearch) {
  try {
    return { state: "ready" as const, listing: await listProductAllergens(await activeContext("catalogue"), search) };
  } catch (error) {
    if (error instanceof InventoryError && error.status === 401) redirect("/auth/sign-in");
    if (error instanceof InventoryError && error.status === 403 && error.fields.email === "EMAIL_NOT_VERIFIED") redirect("/auth/verify-email");
    const unavailable = missingInventorySchema(error);
    if (!unavailable && !(error instanceof InventoryError && [404, 409].includes(error.status))) throw error;
    return { state: unavailable ? "unavailable" as const : "unselected" as const };
  }
}

export default async function AllergensPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  await guardPage("catalogue");
  const loaded = await load(allergenSearch(await searchParams));
  if (loaded.state === "ready") return <AllergensFrame><AllergenList key={loaded.listing.locationId} listing={loaded.listing} /></AllergensFrame>;
  const unavailable = loaded.state === "unavailable";
  return <AllergensFrame><section className="app-error-panel"><h2>{unavailable ? "Allergen checks are not available yet" : "Choose a restaurant"}</h2><p>{unavailable ? "The database needs its latest update for this environment." : "Select a restaurant in the header to see which labels need checking there."}</p></section></AllergensFrame>;
}
