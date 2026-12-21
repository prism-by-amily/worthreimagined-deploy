import { formatCount, formatMoney } from "./format";
import type { DashboardMetricKey, DashboardSummary, KpiDisplayState, Metric } from "./types";

export type DashboardCardContent = { description: string; display: KpiDisplayState };

const descriptions: Record<DashboardMetricKey, string> = {
  totalStockBatches: "Active stock batches",
  expiringSoon: "Within 10 days",
  urgentExpiries: "Within 24 hours",
  inventoryValue: "What you paid for what’s in stock",
  stockAtRisk: "Estimated potential loss",
  predictedSurplus: "Batches, estimated from your stock checks",
};

function available<M extends Metric<unknown>>(metric: M): metric is Extract<M, { state: "ready" | "empty" }> {
  return metric.state === "ready" || metric.state === "empty";
}

export function getDashboardCardContent(summary: DashboardSummary, key: DashboardMetricKey): DashboardCardContent {
  let description = descriptions[key];
  const metric = summary[key];
  const unavailable = (): DashboardCardContent => ({
    description,
    display: { state: "unavailable", label: key === "stockAtRisk" || key === "predictedSurplus" ? "Not available" : "Awaiting data" },
  });

  if (metric.state === "error") {
    // Only safe product copy reaches the UI; upstream error details stay server-side.
    return { description, display: { state: "error", message: "This metric couldn’t be loaded." } };
  }
  if (!available(metric) || summary.scope.state !== "verified" || !summary.asOf) return unavailable();
  const snapshot = Date.parse(summary.asOf);
  if (!Number.isFinite(snapshot) || metric.source.asOf !== summary.asOf) return unavailable();

  if (key === "predictedSurplus") {
    const forecast = summary.predictedSurplus;
    if (!available(forecast)) return unavailable();
    const generatedAt = Date.parse(forecast.source.generatedAt);
    const validUntil = Date.parse(forecast.source.validUntil);
    if (!forecast.source.modelVersion.trim() || !Number.isFinite(generatedAt) || !Number.isFinite(validUntil) || generatedAt > snapshot || validUntil <= snapshot) return unavailable();
  }

  try {
    let value: string;
    switch (key) {
      case "totalStockBatches": {
        const stock = summary.totalStockBatches;
        if (!available(stock)) return unavailable();
        value = formatCount(stock.value.batches);
        description = `${formatCount(stock.value.uniqueProducts)} different ${stock.value.uniqueProducts === 1 ? "product" : "products"}`;
        break;
      }
      case "inventoryValue": {
        const valuation = summary.inventoryValue;
        if (!available(valuation)) return unavailable();
        value = formatMoney(valuation.value.knownValue);
        if (!valuation.value.complete) description = `Leaves out ${formatCount(valuation.value.unknownCostBatchCount)} ${valuation.value.unknownCostBatchCount === 1 ? "batch" : "batches"} with no recorded cost`;
        break;
      }
      case "stockAtRisk": {
        const money = summary[key];
        if (!available(money)) return unavailable();
        value = formatMoney(money.value);
        break;
      }
      default: {
        const count = summary[key];
        if (!available(count)) return unavailable();
        value = formatCount(count.value);
      }
    }
    if ((key === "expiringSoon" || key === "urgentExpiries") && metric.source.kind === "inventory" && metric.source.dateTypeCounts?.bestBefore) description += ` · ${formatCount(metric.source.dateTypeCounts.bestBefore)} best-before`;
    const status = key === "stockAtRisk" || key === "predictedSurplus" || metric.quality === "estimated"
      ? { tone: "neutral" as const, label: "Estimated" }
      : metric.quality === "mixed" ? { tone: "attention" as const, label: "Includes estimates" } : undefined;
    const partial = key === "inventoryValue" && available(summary.inventoryValue) && !summary.inventoryValue.value.complete;
    return { description, display: { state: metric.state, value, status: partial ? { tone: "attention", label: status ? `Partial · ${status.label.toLowerCase()}` : "Partial valuation" } : status } };
  } catch {
    return { description, display: { state: "error", message: "This metric couldn’t be loaded." } };
  }
}
