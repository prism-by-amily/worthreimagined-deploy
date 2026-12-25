import type { Metadata } from "next";
import { RedistributionFrame } from "@/components/redistribution/redistribution-frame";
import { RedistributionWorkspace } from "@/components/redistribution/redistribution-workspace";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { activeContext } from "@/lib/inventory/context";
import { guardPage } from "@/lib/inventory/page-guard";
import { InventoryError, missingInventorySchema } from "@/lib/inventory/errors";
import { offerSearch, type OfferSearch } from "@/lib/redistribution/offers";
import { listOffers } from "@/lib/redistribution/service";

export const metadata: Metadata = { title: "Redistribution" };

async function load(search: OfferSearch) {
  try {
    return { state: "ready" as const, listing: await listOffers(await activeContext("redistribution"), search) };
  } catch (error) {
    if (error instanceof InventoryError && error.status === 401) redirect("/auth/sign-in");
    if (error instanceof InventoryError && error.status === 403 && error.fields.email === "EMAIL_NOT_VERIFIED") redirect("/auth/verify-email");
    const unavailable = missingInventorySchema(error);
    if (!unavailable && !(error instanceof InventoryError && [404, 409].includes(error.status))) throw error;
    return { state: unavailable ? "unavailable" as const : "unselected" as const };
  }
}
export default async function RedistributionPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  await guardPage("redistribution");
  const loaded = await load(offerSearch(await searchParams));
  if (loaded.state === "ready") return <RedistributionWorkspace key={loaded.listing.locationId} listing={loaded.listing} />;
  const unavailable = loaded.state === "unavailable";
  return <RedistributionFrame><section className="app-error-panel"><h2>{unavailable ? "Redistribution setup is not available yet" : "Choose a restaurant"}</h2><p>{unavailable ? "The offers database needs to be activated for this environment." : "Select a restaurant in the header to see its plans and offers."}</p></section></RedistributionFrame>;
}
