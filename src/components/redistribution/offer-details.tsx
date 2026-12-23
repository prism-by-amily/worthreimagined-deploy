import Link from "next/link";
import { useState } from "react";
import { Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StockActionSummary } from "@/components/expiry/stock-action-summary";
import { IngredientIllustration } from "@/components/stock/ingredient-illustration";
import outlook from "@/components/stock/outlook.module.css";
import { stockDate, stockQuantity } from "@/lib/inventory/listing";
import { audienceLabels, collectionWindow, offerUnit, type OfferListing, type OfferStatus, type OfferView } from "@/lib/redistribution/offers";
import { AllergenLine } from "@/components/allergens/allergen-line";
import { allergenBlock, allergenWarnings, productAllergensHref } from "@/lib/allergens/allergens";
import styles from "./redistribution.module.css";

export function offerTerms(row: OfferView) {
  if (row.mode !== "SALE") return "Donation";
  return `${new Intl.NumberFormat("en-GB", { style: "currency", currency: row.currency }).format(row.priceMinor / 100)} per ${offerUnit(row.stock.unit).label}`;
}
const verdicts: Record<Exclude<OfferStatus, "PLANNED">, { title: string; text: string; tone: string }> = {
  AVAILABLE: { title: "Open for collection", text: "Agree the recipient and the handover with them directly.", tone: "good" },
  NEEDS_REVIEW: { title: "Needs review", text: "The stock, plan or date changed after this was offered. Check the food before anyone collects it.", tone: "warn" },
  EXPIRED: { title: "Collection time has passed", text: "This food is no longer set aside. You can offer it again if its plan and date still allow it.", tone: "quiet" },
  CANCELLED: { title: "Cancelled", text: "This food is no longer set aside.", tone: "quiet" },
  DELETED: { title: "Deleted", text: "Restore it to bring back the same terms.", tone: "quiet" },
};

export function OfferDetails({ row, listing, pending, error, onChange }: { row: OfferView; listing: OfferListing; pending: boolean; error: string; onChange: (action: "cancel" | "delete" | "restore") => void }) {
  const [confirming, setConfirming] = useState(false);
  const { stock } = row, { timeZone, canManage } = listing, plan = row.source === "plan";
  const unchecked = allergenBlock(stock.allergens), hidden = row.status === "NEEDS_REVIEW" && unchecked;
  const verdict = hidden ? { ...verdicts.NEEDS_REVIEW, text: `${unchecked} Charities and individuals can’t see it until then.` }
    : row.status === "PLANNED" ? { title: stock.blocked ? "Can’t be offered yet" : "Waiting for an offer", text: stock.blocked ?? "A manager can create the offer.", tone: stock.blocked ? "warn" : "quiet" } : verdicts[row.status];
  const when = row.collectionStart && row.collectionEnd ? collectionWindow(row.collectionStart, row.collectionEnd, timeZone) : null;
  return <div className={outlook.details}>
    <div className={styles.who}><span className={outlook.art}><IngredientIllustration name={stock.name} /></span><div><h3>{stock.name}</h3><p>{[stock.brand, `Batch ${stock.batchLabel}`].filter(Boolean).join(" · ")}</p></div></div>
    <div className={styles.verdict} data-tone={verdict.tone}><strong>{verdict.title}</strong><p>{verdict.text}</p>{canManage && unchecked && (hidden || plan && stock.blocked === unchecked) && <Link href={productAllergensHref(stock.productId)}>Check allergens</Link>}</div>
    <dl className={styles.facts}>
      <div><dt>{plan ? "Left to offer" : "Amount"}</dt><dd>{stockQuantity(row.quantity, stock.unit)}</dd></div>
      {!plan && <div><dt>Offer</dt><dd>{offerTerms(row)}<small>{row.mode === "DONATION" ? "Free to collect" : "Discounted sale"}</small></dd></div>}
      {when && <div><dt>Collection</dt><dd>{when.day}<small>{when.time} ({timeZone})</small></dd></div>}
      {row.audience && <div><dt>Open to</dt><dd>{audienceLabels[row.audience]}</dd></div>}
      <div><dt>Printed date</dt><dd>{stock.dateType === "NOT_APPLICABLE" ? "Not applicable" : stockDate(stock.printedDate, timeZone)}<small>{stock.dateType === "USE_BY" ? "Use-by, a safety date" : stock.dateType === "BEST_BEFORE" ? "Best-before, a quality date" : stock.dateType === "UNKNOWN" ? "Date type not checked" : "Confirmed when registered"}</small></dd></div>
      <div><dt>Storage</dt><dd>{stock.storage}</dd></div>
      <div className={styles.full}><dt>Allergens</dt><dd>{stock.allergens.label ? <AllergenLine label={stock.allergens.label} /> : allergenWarnings[stock.allergens.status === "CONFIRMED" ? "UNCHECKED" : stock.allergens.status]}</dd></div>
      {!plan && <div className={styles.full}><dt>Collection notes</dt><dd className={styles.notes}>{row.notes || "None recorded"}</dd></div>}
    </dl>
    <div className={styles.plan}><StockActionSummary plan={stock.plan} unit={stock.unit} timeZone={timeZone} /><Link href={`/expiry-management?${new URLSearchParams({ q: stock.batchCode })}`}>See its plan in Expiry Management</Link></div>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {canManage && !plan && (row.status === "DELETED" ? <div className={styles.actions}><Button type="button" disabled={pending} onClick={() => onChange("restore")}><Undo2 size={16} aria-hidden="true" />{pending ? "Restoring…" : "Restore offer"}</Button></div>
      : confirming ? <div className={styles.confirm} role="group" aria-label="Confirm deletion"><p>Delete this offer? Its food will be free to offer again, and you can restore it from Deleted.</p><div className={styles.actions}>
        <Button type="button" className={styles.danger} disabled={pending} autoFocus onClick={() => onChange("delete")}>{pending ? "Deleting…" : "Yes, delete it"}</Button><Button type="button" variant="outline" disabled={pending} onClick={() => setConfirming(false)}>Keep offer</Button></div></div>
      : <div className={styles.actions}>{row.status !== "CANCELLED" && <Button type="button" variant="outline" disabled={pending} onClick={() => onChange("cancel")}>{pending ? "Cancelling…" : "Cancel offer"}</Button>}<Button type="button" variant="outline" className={styles.remove} disabled={pending} onClick={() => setConfirming(true)}><Trash2 size={16} aria-hidden="true" />Delete offer</Button></div>)}
  </div>;
}
