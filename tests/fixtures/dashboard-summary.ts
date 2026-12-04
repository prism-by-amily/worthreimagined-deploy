// Development/test fixtures only. Never import this module from application code.
import type { DashboardSummary, InventorySource } from "../../src/lib/dashboard/types";

if (process.env.NODE_ENV === "production") throw new Error("Dashboard fixtures must not be used in production.");

const asOf = "2026-12-04T12:00:00.000Z";
const source: InventorySource = { kind: "inventory", asOf };

export const dashboardSummaryFixture: DashboardSummary = {
  scope: { state: "verified", organisationId: "fixture-organisation", locationId: "fixture-location", timeZone: "Europe/London" },
  asOf,
  totalStockBatches: { state: "ready", value: { batches: 248, uniqueProducts: 86 }, quality: "verified", source },
  expiringSoon: { state: "ready", value: 23, quality: "verified", source },
  urgentExpiries: { state: "ready", value: 8, quality: "verified", source },
  inventoryValue: { state: "ready", value: { knownValue: { minorUnits: "845000", currency: "GBP" }, unknownCostBatchCount: 0, complete: true }, quality: "verified", source },
  stockAtRisk: { state: "ready", value: { minorUnits: "48600", currency: "GBP" }, quality: "estimated", source: { kind: "risk-estimate", asOf, method: "development-fixture" } },
  predictedSurplus: { state: "ready", value: 14, quality: "estimated", source: { kind: "forecast", asOf, generatedAt: "2026-12-04T11:00:00.000Z", validUntil: "2026-12-05T12:00:00.000Z", modelVersion: "development-fixture" } },
};

export const emptyDashboardSummaryFixture: DashboardSummary = {
  ...dashboardSummaryFixture,
  totalStockBatches: { state: "empty", value: { batches: 0, uniqueProducts: 0 }, quality: "verified", source },
  expiringSoon: { state: "empty", value: 0, quality: "verified", source },
  urgentExpiries: { state: "empty", value: 0, quality: "verified", source },
  inventoryValue: { state: "empty", value: { knownValue: { minorUnits: "0", currency: "GBP" }, unknownCostBatchCount: 0, complete: true }, quality: "verified", source },
  stockAtRisk: { state: "unavailable", reason: "risk_not_available" },
  predictedSurplus: { state: "unavailable", reason: "forecast_not_available" },
};

export const errorDashboardSummaryFixture: DashboardSummary = {
  ...dashboardSummaryFixture,
  totalStockBatches: { state: "error", message: "Test inventory source failure" },
  expiringSoon: { state: "error", message: "Test inventory source failure" },
  urgentExpiries: { state: "error", message: "Test inventory source failure" },
  inventoryValue: { state: "error", message: "Test inventory source failure" },
  stockAtRisk: { state: "error", message: "Test risk source failure" },
  predictedSurplus: { state: "error", message: "Test forecast source failure" },
};
