import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { activeContext } from "@/lib/inventory/context";
import { getBatchLabels } from "@/lib/inventory/containers";
import { containerHref, labelAppUrl, printedExpiryLabel } from "@/lib/inventory/container-labels";
import { InventoryError } from "@/lib/inventory/errors";
import { uuid } from "@/lib/inventory/validation";
import { qrSymbol } from "@/lib/inventory/qr";
import { PrintLabels } from "@/components/inventory/print-labels";
import { StockActionSummary } from "@/components/expiry/stock-action-summary";
import styles from "@/components/inventory/container-labels.module.css";

export const metadata: Metadata = { title: "Container labels", robots: { index: false, follow: false } };

async function load(id: string) {
  try { return await getBatchLabels(await activeContext("deliveries"), uuid(id, "batch")); }
  catch (error) {
    if (error instanceof InventoryError) {
      if (error.status === 401) redirect("/auth/sign-in");
      if (error.status === 403 && error.fields.email === "EMAIL_NOT_VERIFIED") redirect("/auth/verify-email");
      if (error.status === 409) redirect("/inventory");
      if ([404, 422].includes(error.status)) notFound();
    }
    throw error;
  }
}

export default async function BatchLabelsPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const id = (await params).id;
  const batch = await load(id);
  const config = labelAppUrl(process.env.WORTH_APP_URL);
  const expiry = printedExpiryLabel(batch.dateType, batch.printedExpiryDate);
  const hasContainers = batch.containers.length > 0;
  return <div className={styles.printPage} data-container-label-sheet>
    <div className={styles.controls}>
      <Link href="/inventory">Back to Inventory</Link>
      <div className="app-page-heading"><h1>Container labels</h1><p>{batch.productName} · {batch.internalCode} · {batch.locationName}</p></div>
      {batch.action && <div className={styles.batchPlan}><StockActionSummary plan={batch.action} timeZone={batch.timeZone} unit={batch.unit} /><Link href={`/expiry-management?${new URLSearchParams({ q: batch.internalCode })}`}>View batch action plan →</Link></div>}
      {!hasContainers ? <section className="app-error-panel"><h2>No container labels</h2><p>{batch.trackingMode === "BULK" ? "Bulk stock has no individual containers." : "This batch has no retained containers. Rejected deliveries do not create container records."}</p></section>
        : config.error ? <section className="app-error-panel" role="status"><h2>Configure the label URL</h2><p>{config.error}</p><p>Restart the app after updating its environment. No QR labels have been generated.</p></section>
        : <><div className={styles.printToolbar}><p>{batch.containers.length} containers · {batch.containers.length} labels</p><PrintLabels /></div><p>Print on A4 paper at 100% scale with browser headers and footers off, then cut along the borders. Each label belongs to its printed container serial. Reprinting uses the same QR.</p><p>QR destination: <strong>{config.url}</strong>. Open this address on a phone and confirm it reaches this app before attaching labels. Scanning requires sign-in and restaurant access.</p></>}
    </div>
    {hasContainers && config.url && <div className={styles.sheet} aria-label="Container label sheet">
      {batch.containers.map((container) => {
        const href = containerHref(container.id);
        const qr = qrSymbol(config.url + href);
        return <article className={styles.label} key={container.id} data-container-id={container.id}>
          <h2>{batch.productName}</h2>
          <div className={styles.labelBody}>
            <Link href={href} className={styles.qr} aria-label={`View container ${container.serial}`}>
              <svg role="img" aria-label={`QR for ${container.serial}`} viewBox={`0 0 ${qr.size} ${qr.size}`} shapeRendering="crispEdges"><rect width={qr.size} height={qr.size} fill="#fff" /><path d={qr.path} fill="#000" /></svg>
            </Link>
            <dl>
              <div><dt>Batch</dt><dd>{batch.internalCode}</dd></div>
              <div><dt>Container</dt><dd>{container.serial}</dd></div>
              <div><dt className={styles.expiry}>{expiry}</dt></div>
              {container.disposition !== "ACCEPTED" && <div><dt>Disposition</dt><dd>{container.disposition === "QUARANTINED" ? "Quarantined" : "Rejected"}</dd></div>}
              {container.state !== "SEALED" && <div><dt>State</dt><dd>{container.state.toLowerCase()}</dd></div>}
            </dl>
          </div>
        </article>;
      })}
    </div>}
  </div>;
}
