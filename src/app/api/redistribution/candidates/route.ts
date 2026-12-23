import { activeContext } from "@/lib/inventory/context";
import { handle, json } from "@/lib/inventory/http";
import { uuid } from "@/lib/inventory/validation";
import { listCandidates } from "@/lib/redistribution/service";

export async function GET(request: Request) {
  return handle(async () => {
    const params = new URL(request.url).searchParams;
    const page = params.get("page") ?? "1";
    const planId = params.get("planId");
    return json(await listCandidates(await activeContext("redistribution"), (params.get("q") ?? "").trim().slice(0, 150), /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1, planId ? uuid(planId, "plan") : undefined));
  });
}
