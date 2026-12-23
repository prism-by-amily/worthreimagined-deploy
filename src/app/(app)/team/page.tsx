import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { TeamWorkspace } from "@/components/team/team-workspace";
import { listTeam } from "@/lib/accounts/team";
import { activeContext } from "@/lib/inventory/context";
import { guardPage } from "@/lib/inventory/page-guard";
import { InventoryError, missingInventorySchema } from "@/lib/inventory/errors";

export const metadata: Metadata = { title: "Team" };

async function load() {
  try {
    return { state: "ready" as const, team: await listTeam(await activeContext("team")) };
  } catch (error) {
    if (error instanceof InventoryError && error.status === 401) redirect("/auth/sign-in");
    if (error instanceof InventoryError && error.status === 403 && error.fields.email === "EMAIL_NOT_VERIFIED") redirect("/auth/verify-email");
    const unavailable = missingInventorySchema(error);
    if (!unavailable && !(error instanceof InventoryError && [404, 409].includes(error.status))) throw error;
    return { state: unavailable ? "unavailable" as const : "unselected" as const };
  }
}

export default async function TeamPage() {
  await connection();
  await guardPage("team");
  const loaded = await load();
  return <>
    <div className="app-page-heading"><h1>Team</h1><p>Who can use this restaurant, and what each person can do.</p></div>
    {loaded.state === "ready"
      ? <TeamWorkspace key={loaded.team.locationId} initial={loaded.team} />
      : <section className="app-error-panel"><h2>{loaded.state === "unavailable" ? "Team setup is not available yet" : "Choose a restaurant"}</h2><p>{loaded.state === "unavailable" ? "The database needs its latest update for this environment." : "Select a restaurant in the header to see who works there."}</p></section>}
  </>;
}
