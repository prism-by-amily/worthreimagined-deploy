import Link from "next/link";
import type { InventoryContext } from "@/lib/inventory/context";
import { productActionPlans } from "@/lib/expiry/plan-summaries";
import { StockActionSummary } from "./stock-action-summary";
import styles from "./product-action-plans.module.css";

export async function ProductActionPlans({ context, productId, productName }: { context: InventoryContext; productId: string; productName: string }) {
  const { items, hasMore } = await productActionPlans(context, productId);
  if (!items.length) return null;
  return <section className={styles.plans} aria-labelledby="product-action-plans-heading">
    <h2 id="product-action-plans-heading">Batch action plans</h2>
    <ul>{items.map((item) => <li key={item.plan.id}>
      <span>Batch {item.batchLabel}</span><StockActionSummary plan={item.plan} unit={item.unit} timeZone={context.timeZone} />
      <Link href={`/expiry-management?${new URLSearchParams({ q: item.batchCode })}`}>View plan →</Link>
    </li>)}</ul>
    {hasMore && <Link href={`/inventory?${new URLSearchParams({ q: productName })}`}>View all batches in Inventory →</Link>}
  </section>;
}
