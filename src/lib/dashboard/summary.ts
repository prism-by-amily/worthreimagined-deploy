import "server-only";
import { verifiedUser } from "@/lib/organisations";
import { activeContext } from "@/lib/inventory/context";
import { InventoryError, missingInventorySchema } from "@/lib/inventory/errors";
import { inventoryOverview } from "@/lib/inventory/queries";
import type { DashboardSummary } from "./types";

export async function getDashboardSummary(): Promise<DashboardSummary | null> {
  if (!(await verifiedUser())) return null;

  try {
    const context = await activeContext();
    return (await inventoryOverview(context)).summary;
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
