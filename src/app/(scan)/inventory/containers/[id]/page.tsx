import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { Brand } from "@/components/brand";
import { AllergenLine, AllergenWarning } from "@/components/allergens/allergen-line";
import { StockActionSummary } from "@/components/expiry/stock-action-summary";
import { getContainer } from "@/lib/inventory/containers";
import { containerHref, printedExpiryLabel } from "@/lib/inventory/container-labels";
import { InventoryError } from "@/lib/inventory/errors";
import { stockQuantity } from "@/lib/inventory/listing";
import styles from "@/components/inventory/container-labels.module.css";

export const metadata: Metadata = { title: "Container details", robots: { index: false, follow: false } };

async function load(id: string) {
  try { return await getContainer(id); }
  catch (error) {
    if (error instanceof InventoryError) {
      if (error.status === 401) redirect(`/auth/sign-in?next=${encodeURIComponent(containerHref(id))}`);
      if (error.status === 403 && error.fields.email === "EMAIL_NOT_VERIFIED") redirect(`/auth/verify-email?next=${encodeURIComponent(containerHref(id))}`);
      if ([404, 422].includes(error.status)) notFound();
    }
    throw error;
  }
}

// A focused scan destination, outside the active-location workspace layout:
// phones may have no location cookie, and sign-in must retain this exact QR.
export default async function ContainerPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const container = await load((await params).id);
  return <main id="main" className={styles.containerPage}>
    <Brand />
    <section className={styles.containerCard} aria-labelledby="container-heading">
      <p className={styles.eyebrow}>Container details</p>
      <h1 id="container-heading">{container.productName}</h1>
      <StockActionSummary plan={container.action} timeZone={container.timeZone} unit={container.unit} />
      {container.action && <p className={styles.planScope}>Batch plan · Applies to {stockQuantity(container.action.quantity, container.unit)} across this batch.</p>}
      <p>{container.organisationName} · {container.locationName}</p>
      <p className={styles.containerExpiry}>{printedExpiryLabel(container.dateType, container.printedExpiryDate)}</p>
      <div className={styles.containerAllergens}>{container.allergens.label ? <p><AllergenLine label={container.allergens.label} /></p> : <AllergenWarning allergens={container.allergens} advice="Read the pack label before using it." href={container.checkAllergensAt} />}</div>
      <dl className={styles.containerDetails}>
        <div><dt>Container identifier</dt><dd>{container.serial}</dd></div>
        <div><dt>Batch</dt><dd>{container.batchCode}</dd></div>
        <div><dt>Manufacturer batch</dt><dd>{container.manufacturerBatchNumber ?? "Not recorded"}</dd></div>
        <div><dt>State</dt><dd>{container.state.toLowerCase()}</dd></div>
        <div><dt>Disposition</dt><dd>{container.disposition.toLowerCase()}</dd></div>
        {container.remainingQuantity !== null && <div><dt>Remaining quantity</dt><dd>{stockQuantity(container.remainingQuantity, container.unit)}</dd></div>}
        <div><dt>Storage</dt><dd>{container.storage ?? "Not assigned"}</dd></div>
      </dl>
      <Link href="/inventory">Back to Inventory</Link>
    </section>
  </main>;
}
