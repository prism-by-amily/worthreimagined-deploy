import "server-only";
import { verifiedUser } from "@/lib/organisations";
import { activeContext } from "@/lib/inventory/context";
import { InventoryError, missingInventorySchema } from "@/lib/inventory/errors";
import { inventoryOverview } from "@/lib/inventory/queries";
import { predictedSurplus } from "@/lib/stock/queries";
import type { DashboardSummary } from "./types";

export async function getDashboardSummary(): Promise<DashboardSummary | null> {
  if (!(await verifiedUser())) return null;

  try {
    const context = await activeContext();
    const generatedAt = new Date();
    const [{ summary }, forecast] = await Promise.all([
      inventoryOverview(context),
      // A failed forecast must not hide the rest of the dashboard.
      predictedSurplus(context, generatedAt).catch((error: unknown) => { console.error("Predicted surplus is unavailable.", error); return null; }),
    ]);
    return { ...summary, predictedSurplus: forecast === null ? { state: "error", message: "The surplus forecast couldn’t be loaded." }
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
    asOf: null,
    totalStockBatches: { state: "unavailable", reason: "inventory_not_connected" },
    expiringSoon: { state: "unavailable", reason: "inventory_not_connected" },
    urgentExpiries: { state: "unavailable", reason: "inventory_not_connected" },
    inventoryValue: { state: "unavailable", reason: "inventory_not_connected" },
    stockAtRisk: { state: "unavailable", reason: "risk_not_available" },
    predictedSurplus: { state: "unavailable", reason: "forecast_not_available" },
  };
}
