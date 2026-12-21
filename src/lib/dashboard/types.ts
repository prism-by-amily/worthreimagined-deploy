import type { Attention, CountsDue, Horizon } from "./horizon";

export type DashboardScope =
  | { state: "unselected"; reason: "location_source_unavailable" | "selection_required" }
  | { state: "verified"; organisationId: string; locationId: string; timeZone: string };

export type MetricQuality = "verified" | "estimated" | "mixed";
export type InventorySource = { kind: "inventory"; asOf: string; dateTypeCounts?: { useBy: number; bestBefore: number; opened: number } };
export type RiskSource = { kind: "risk-estimate"; asOf: string; method: string };
export type ForecastSource = {
  kind: "forecast";
  asOf: string;
  generatedAt: string;
  validUntil: string;
  modelVersion: string;
};
export type MetricSource = InventorySource | RiskSource | ForecastSource;
export type UnavailableReason = "scope_required" | "inventory_not_connected" | "risk_not_available" | "forecast_not_available";

export type Metric<T, Source extends MetricSource = MetricSource> =
  | { state: "ready" | "empty"; value: T; quality: MetricQuality; source: Source }
  | { state: "unavailable"; reason: UnavailableReason }
  | { state: "error"; message: string };

// Decimal strings preserve precision across server/JSON boundaries. Currency
// determines the minor-unit scale; different currencies are never combined.
export type Money = { minorUnits: string; currency: string };
export type InventoryValuation = { knownValue: Money; unknownCostBatchCount: number; complete: boolean };

export interface DashboardSummary {
  scope: DashboardScope;
  // A data snapshot timestamp, not the time an empty response was rendered.
  asOf: string | null;
  totalStockBatches: Metric<{ batches: number; uniqueProducts: number }, InventorySource>;
  expiringSoon: Metric<number, InventorySource>;
  urgentExpiries: Metric<number, InventorySource>;
  inventoryValue: Metric<InventoryValuation, InventorySource>;
  stockAtRisk: Metric<Money, RiskSource>;
  predictedSurplus: Metric<number, ForecastSource>;
}

/** The summary plus what the page draws. A null part couldn't be loaded, or has no restaurant yet. */
export type Dashboard = DashboardSummary & { horizon: Horizon | null; attention: Attention | null; counts: CountsDue | null; refreshAt: string | null };

export type DashboardMetricKey = Exclude<keyof DashboardSummary, "scope" | "asOf">;

export type KpiTrend = {
  direction: "up" | "down" | "flat";
  sentiment: "positive" | "negative" | "neutral";
  label: string;
};
export type KpiStatus = { tone: "neutral" | "positive" | "attention" | "critical"; label: string };

export type KpiDisplayState =
  | { state: "ready" | "empty"; value: string; trend?: KpiTrend; status?: KpiStatus }
  | { state: "loading" }
  | { state: "unavailable"; label: "Awaiting data" | "Not available" }
  | { state: "error"; message: string };
