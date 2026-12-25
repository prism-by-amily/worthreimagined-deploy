import { activeContext } from "@/lib/inventory/context";
import { handle, json } from "@/lib/inventory/http";
import { notifications } from "@/lib/notifications/service";

// Counts are the one job managers and staff share; the service adds the manager lines.
export async function GET() { return handle(async () => json(await notifications(await activeContext("counts")))); }
