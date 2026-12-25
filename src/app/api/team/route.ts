import { revalidatePath } from "next/cache";
import { addTeamMember, listTeam } from "@/lib/accounts/team";
import { parseNewMember } from "@/lib/accounts/team-input";
import { activeContext } from "@/lib/inventory/context";
import { handle, input, json } from "@/lib/inventory/http";

// People at the selected restaurant. Managers only; staff get the usual 404.
export async function GET() { return handle(async () => json(await listTeam(await activeContext("team")))); }

export async function POST(request: Request) { return handle(async () => {
  const context = await activeContext("team");
  const member = parseNewMember(await input(request, 2000));
  // input() has already checked this is the app's own origin; Neon Auth sees the same one a browser would send.
  const result = await addTeamMember(context, member, request.headers.get("origin")!);
  revalidatePath("/team");
  return json(result, 201);
}); }
