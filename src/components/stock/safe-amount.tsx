import Link from "next/link";
import type { SafeAmount, SurplusAdvice } from "@/lib/stock/surplus";
import { outlookAmount } from "./consumption-format";
import styles from "./outlook.module.css";

const doubts = {
  days: "It needs 28 days of regular counts first.", growing: "Use keeps growing, so past counts are a poor guide.",
  uneven: "Use varies too much to split safely between several batches.",
};

/** One batch's safe amount. Only a proven amount gets a button, and a person still confirms the plan. */
export function SafeBatch({ batch, unit, sample }: { batch: SafeAmount; unit: string; sample?: boolean }) {
  const quantity = outlookAmount(batch.quantity, unit), none = Number(batch.quantity) === 0;
  const record = `This limit held in ${batch.passed} of ${batch.tested} past tests.`;
  if (none) return <div className={styles.safe}><p>None is safe to give away yet. On busy days the kitchen could use it all.</p></div>;
  if (batch.unproven) return <div className={styles.safe}><p><strong>{quantity}</strong> may be spare, but don’t rely on it yet. {batch.unproven === "record" ? record : doubts[batch.unproven]}</p></div>;
  return <div className={styles.safe} data-proven="true"><p><strong>{quantity} safe to give away</strong></p><p>Even on busier days than usual, the kitchen shouldn’t need it. {record}</p>
    {sample ? <p className={styles.riskNotes}>In your own kitchen, a button here starts the plan.</p>
      : <Link href={`/expiry-management?${new URLSearchParams({ q: batch.code, give: batch.quantity })}`}>Plan to give away {quantity}</Link>}</div>;
}

/** Why no safe amount is shown yet. */
export function SafeStatus({ surplus }: { surplus: SurplusAdvice | null }) {
  if (!surplus || surplus.state === "ready") return null;
  return <p className={styles.riskNotes}>{surplus.state === "learning"
    ? `Safe amount to give away: still learning. It has ${surplus.days} of the 14 days of regular counts it needs.`
    : "Safe amount to give away: count this ingredient again first. The last count is over 2 days old."}</p>;
}
