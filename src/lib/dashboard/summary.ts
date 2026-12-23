import "server-only";
import { verifiedUser } from "@/lib/organisations";
import { activeContext } from "@/lib/inventory/context";
import { InventoryError, missingInventorySchema } from "@/lib/inventory/errors";
import { inventoryOverview } from "@/lib/inventory/queries";
import { expiryAttention } from "@/lib/expiry/list";
import { expiryDates } from "@/lib/expiry/presentation";
import { kitchenToday } from "@/lib/stock/queries";
import type { Dashboard } from "./types";

/** A failed extra must not hide the rest of the dashboard. */
const optional = <T>(name: string, load: Promise<T>) => load.catch((error: unknown) => { console.error(`${name} is unavailable.`, error); return null; });

export async function getDashboardSummary(): Promise<Dashboard | null> {
  if (!(await verifiedUser())) return null;

  try {
    const context = await activeContext("dashboard");
    const generatedAt = new Date();
    const [{ summary, horizon }, kitchen, attention] = await Promise.all([
      inventoryOverview(context),
      optional("The surplus forecast", kitchenToday(context, generatedAt)),
      optional("The expiry reminder count", expiryAttention(context)),
    ]);
    const forecast = kitchen && kitchen.surplus;
    return { ...summary, horizon, attention, counts: kitchen && kitchen.counts, refreshAt: expiryDates(generatedAt.toISOString(), context.timeZone).refreshAt, predictedSurplus: forecast === null ? { state: "error", message: "The surplus forecast couldn’t be loaded." }
      // Without one usable forecast, zero would claim that nothing is at risk.
      : !forecast.checked || !summary.asOf ? { state: "unavailable", reason: "forecast_not_available" }
      : { state: forecast.batches ? "ready" : "empty", value: forecast.batches, quality: "estimated", source: {
        kind: "forecast", asOf: summary.asOf, generatedAt: generatedAt.toISOString(), validUntil: new Date(generatedAt.getTime() + 3_600_000).toISOString(), modelVersion: "stock-outlook-1",
      } } };
  } catch (error) {
    if (!missingInventorySchema(error) && !(error instanceof InventoryError && [404,409].includes(error.status))) throw error;
  }
  // No location is silently selected. Unmigrated production databases remain
  // usable while the separately reviewed inventory migration awaits deployment.
  return {
    scope: { state: "unselected", reason: "location_source_unavailable" },
    asOf: null, horizon: null, attention: null, counts: null, refreshAt: null,
    totalStockBatches: { state: "unavailable", reason: "inventory_not_connected" },
    expiringSoon: { state: "unavailable", reason: "inventory_not_connected" },
    urgentExpiries: { state: "unavailable", reason: "inventory_not_connected" },
    inventoryValue: { state: "unavailable", reason: "inventory_not_connected" },
    stockAtRisk: { state: "unavailable", reason: "risk_not_available" },
    predictedSurplus: { state: "unavailable", reason: "forecast_not_available" },
  };
}
