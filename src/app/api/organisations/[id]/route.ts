import { currentUser, findOrganisation } from "@/lib/organisations";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return Response.json({ error: "Not found" }, { status: 404 });
  const membership = await findOrganisation(id);
  if (!membership) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(membership, { headers: { "Cache-Control": "private, no-store" } });
}
