import { ArrowLeftRight, ClipboardList, Clock3 } from "lucide-react";
import { actionLabel, actionStatusLabel, closedAction, type ActionView } from "@/lib/expiry/actions";
import { stockDate, stockQuantity } from "@/lib/inventory/listing";
import type { Unit } from "@/lib/inventory/types";
import styles from "./stock-action-summary.module.css";

export function StockActionSummary({ plan, timeZone, unit }: { plan: ActionView | null; timeZone: string; unit: Unit }) {
  if (!plan) return null;
  return <span className={styles.summary} data-kind={plan.kind} data-status={plan.status} role="group" aria-label="Batch action plan">
    <span className={styles.title}>{plan.kind === "REDISTRIBUTE" ? <ArrowLeftRight size={15} aria-hidden="true" /> : <ClipboardList size={15} aria-hidden="true" />}{actionLabel(plan.kind)}</span>
    <span className={styles.status}>{actionStatusLabel(plan.status)}</span>
    <span className={styles.due}><Clock3 size={13} aria-hidden="true" /><span>{stockQuantity(plan.quantity, unit)} · {closedAction(plan.status) ? "Updated" : "Due"} <time dateTime={closedAction(plan.status) ? plan.updatedAt : plan.dueAt}>{stockDate(closedAction(plan.status) ? plan.updatedAt : plan.dueAt, timeZone, true)}</time></span></span>
  </span>;
}
