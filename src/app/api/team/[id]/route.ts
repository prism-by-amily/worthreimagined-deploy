import { revalidatePath } from "next/cache";
import { changeTeamRole, removeTeamMember } from "@/lib/accounts/team";
import { parseRemoval, parseRoleChange, userId } from "@/lib/accounts/team-input";
import { activeContext } from "@/lib/inventory/context";
import { handle, input, json } from "@/lib/inventory/http";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Params) { return handle(async () => {
  const context = await activeContext("team");
  const change = parseRoleChange(await input(request, 500));
  const result = await changeTeamRole(context, userId((await params).id), change);
  revalidatePath("/team");
  return json(result);
}); }

export async function DELETE(request: Request, { params }: Params) { return handle(async () => {
  const context = await activeContext("team");
  const { expectedLocationId } = parseRemoval(await input(request, 500));
  const result = await removeTeamMember(context, userId((await params).id), expectedLocationId);
  revalidatePath("/team");
  return json(result);
}); }
