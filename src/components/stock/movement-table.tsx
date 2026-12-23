"use client";
import { Fragment, useEffect, useState } from "react";
import { inventoryRequest as api, messageFor } from "@/components/inventory/client-api";
import { label } from "@/lib/stock/domain";
import type { MovementPackView, MovementView, Paged } from "@/lib/stock/views";
import { amount } from "./consumption-format";
import { dateTime, Pagination } from "./shared";
import styles from "./stock.module.css";

// A capital L, because "1 l" reads as "11" in a column of figures.
const ledgerAmount = (value: string, unit: string) => amount(value, unit).replace(/ l$/, " L");
const balance = (line: { previousStockQuantity: string | null; updatedStockQuantity: string | null; unit: string }) =>
  line.previousStockQuantity === null || line.updatedStockQuantity === null ? "Not recorded at the time" : `${Number(line.previousStockQuantity) === 0 ? "0" : ledgerAmount(line.previousStockQuantity, line.unit)} → ${ledgerAmount(line.updatedStockQuantity, line.unit)}`;

export function MovementTable({ items, staff, timeZone }: { items: MovementView[]; staff: boolean; timeZone: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const headings = ["Ingredient / batch", "Movement", "Quantity", ...(staff ? [] : ["Batch balance"]), "Time / actor", "Reference"];
  return <div className={styles.tableWrap}><table className={styles.table}>
    <caption className="sr-only">Stock movement ledger for the selected restaurant</caption>
    <thead><tr>{headings.map(heading => <th key={heading}>{heading}</th>)}</tr></thead>
    <tbody>{items.map(m => {
      const expanded = open === m.id, batch = m.batch.manufacturerBatchNumber ?? m.batch.internalCode;
      return <Fragment key={m.id}>
        <tr>
          <td><strong>{m.batch.product.name}</strong><small>{batch}</small>
            <button type="button" className={styles.movementToggle} aria-expanded={expanded} aria-controls={expanded ? `movement-${m.id}` : undefined} onClick={() => setOpen(expanded ? null : m.id)}>
              {expanded ? "Hide" : "Show"} {m.packs > 1 ? `${m.packs} packs` : "details"}<span className="sr-only"> for {m.batch.product.name}, {batch}</span>
            </button></td>
          <td><span className={styles.badge}>{label(m.transactionType)}</span><small>{label(m.fromBucket)} → {label(m.toBucket)}</small>{!m.affectsStock && <small>Historical record · already included in a verified count</small>}</td>
          <td>{ledgerAmount(m.quantity, m.unit)}{m.packs > 1 && <small>{m.packs} × {ledgerAmount(m.packQuantity, m.unit)}</small>}</td>
          {!staff && <td>{balance(m)}</td>}
          <td>{dateTime(m.occurredAt, timeZone)}<small>By {m.recordedBy}</small><small>Recorded {dateTime(m.recordedAt, timeZone)}</small></td>
          <td>{m.referenceId ?? "Receipt registration"}<small>{m.reason}</small>{m.compensatesMovementId && <small>Reverses an earlier movement</small>}</td>
        </tr>
        {expanded && <tr id={`movement-${m.id}`} className={styles.movementDetails}><td colSpan={headings.length}>
          {m.packs > 1 ? <MovementPacks movementId={m.id} staff={staff}/> : <p>Movement ID: {m.id}</p>}
          {m.compensatesMovementId && <p>Reverses movement ID: {m.compensatesMovementId}</p>}
        </td></tr>}
      </Fragment>;
    })}</tbody>
  </table></div>;
}

function MovementPacks({ movementId, staff }: { movementId: string; staff: boolean }) {
  const [page, setPage] = useState(1);
  const [packs, setPacks] = useState<Paged<MovementPackView> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    api<Paged<MovementPackView>>(`/api/stock/movements?${new URLSearchParams({ packsOf: movementId, page: String(page) })}`)
      .then(result => { if (live) { setPacks(result); setError(""); } })
      .catch(e => { if (live) setError(messageFor(e)); });
    return () => { live = false; };
  }, [movementId, page]);
  if (error) return <p role="alert" className={styles.error}>{error}</p>;
  if (!packs) return <p role="status">Loading packs…</p>;
  return <><table className={styles.table}>
    <caption className="sr-only">Packs in this delivery</caption>
    <thead><tr><th>Pack</th><th>Quantity</th>{!staff && <th>Batch balance</th>}<th>Movement ID</th></tr></thead>
    <tbody>{packs.items.map((pack, index) => <tr key={pack.id}><td>{(packs.page - 1) * 50 + index + 1}<small>{pack.container?.serial}</small></td><td>{ledgerAmount(pack.quantity, pack.unit)}</td>{!staff && <td>{balance(pack)}</td>}<td>{pack.id}</td></tr>)}</tbody>
  </table>{packs.total > 50 && <Pagination page={packs.page} total={packs.total} size={50} onPage={setPage} busy={packs.page !== page}/>}</>;
}
