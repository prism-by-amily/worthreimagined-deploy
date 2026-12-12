import { handle } from "@/lib/inventory/http";
import { createOrganisation, verifiedUser, listOrganisations } from "@/lib/organisations";
import { sameRequestOrigin } from "@/lib/request-origin";

export async function GET() { return handle(async () => {
  const memberships = await listOrganisations();
  if (!memberships) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return Response.json({ memberships }, { headers: { "Cache-Control": "private, no-store" } });
}); }

export async function POST(request: Request) { return handle(async () => {
  if (!(await verifiedUser())) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!sameRequestOrigin(request)) {
    return Response.json({ error: "Invalid origin" }, { status: 403 });
  }
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid JSON" }, { status: 400 }); }
  if (!body || typeof body !== "object" || !("name" in body) || typeof body.name !== "string" || body.name.trim().length < 2 || body.name.trim().length > 100) {
    return Response.json({ error: "Use an organisation name between 2 and 100 characters." }, { status: 400 });
  }
  const result = await createOrganisation(body.name);
  return Response.json(result, { status: result.created ? 201 : 200, headers: { "Cache-Control": "no-store" } });
}); }
