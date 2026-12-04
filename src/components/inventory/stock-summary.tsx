import { batchQuantities, Decimal } from "@/lib/inventory/quantities";
import { batchCosts } from "@/lib/inventory/costs";
import { formatMoney } from "@/lib/dashboard/format";
import type { BatchInput } from "@/lib/inventory/types";
import styles from "./stock-form.module.css";

function calculateSummary(batches: BatchInput[]) {
  try {
    const received = new Map<string, InstanceType<typeof Decimal>>();
    const usable = new Map<string, InstanceType<typeof Decimal>>();
    let containers = 0; let cost = new Decimal(0); let unknownCosts = 0;
    for (const batch of batches) {
      const q = batchQuantities(batch);
      received.set(q.unit, (received.get(q.unit) ?? new Decimal(0)).plus(q.received));
      usable.set(q.unit, (usable.get(q.unit) ?? new Decimal(0)).plus(q.accepted));
      containers += (batch.acceptedContainerCount ?? 0) + (batch.quarantinedContainerCount ?? 0);
      const purchase = batchCosts(batch);
      if (purchase.total === null) unknownCosts++; else cost = cost.plus(purchase.total);
    }
    const quantityText = (quantities: Map<string, InstanceType<typeof Decimal>>) => [...quantities].map(([unit, value]) => `${value.toFixed()} ${unit === "EACH" ? "pieces" : unit.toLowerCase()}`).join(" · ");
    return { received: quantityText(received), accepted: quantityText(usable), containers, unknownCosts,
      cost: unknownCosts === batches.length ? "Cost not recorded" : formatMoney({ minorUnits: cost.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).mul(100).toFixed(0), currency: "GBP" }) };
  } catch {
    return null;
  }
}

export function StockSummary({ batches }: { batches: BatchInput[] }) {
  const summary = calculateSummary(batches);
  if (!summary) return <p className={styles.hint}>Complete and reconcile batch quantities to see the delivery summary. The server validates the final totals.</p>;
  return <dl className={styles.summary} aria-label="Registration preview">
    <div><dt>Delivered quantity</dt><dd>{summary.received}<small>{summary.accepted} accepted</small></dd></div>
    <div><dt>Retained containers</dt><dd>{summary.containers}<small>Accepted and quarantined</small></dd></div>
    <div><dt>Delivery purchase value</dt><dd>{summary.cost}{summary.unknownCosts > 0 && summary.unknownCosts < batches.length && <small>Known cost only · {summary.unknownCosts} batch cost(s) missing</small>}</dd></div>
  </dl>;
}
