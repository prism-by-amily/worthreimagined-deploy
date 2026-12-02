export const dynamic = "force-dynamic";

// Liveness only: do not expose credentials or imply database readiness.
export function GET() {
  return Response.json({ service: "worth", status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
