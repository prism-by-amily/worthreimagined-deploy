"use client";

import type { InventoryBootstrap } from "@/lib/inventory/types";
import { Dialog } from "@/components/ui/dialog";
import { LocationSetup } from "./location-setup";
import { StockRegistrationForm } from "./stock-registration-form";
import styles from "./stock-form.module.css";

export function AddStockDrawer({ open, onClose, bootstrap, resetKey, onDirtyChange, onBusyChange }: {
  open: boolean; onClose: () => void; bootstrap: InventoryBootstrap; resetKey: number;
  onDirtyChange: (dirty: boolean) => void; onBusyChange: (busy: boolean) => void;
}) {
  const location = bootstrap.locations.find((item) => item.id === bootstrap.selectedId);
  return <Dialog id="add-stock" title="Add stock" className={styles.drawer} open={open} onClose={onClose}>
    {!bootstrap.available || !bootstrap.locations.length ? <LocationSetup bootstrap={bootstrap} />
      : !location ? <div className={styles.setup}><p className={styles.notice}>Choose a restaurant in the header before registering stock.</p><p className={styles.hint}>Close this drawer to select a location. Only restaurants you can access are listed.</p></div>
      : !location.canRegisterStock ? <div className={styles.setup}><p className={styles.notice}>You can view {location.name}, but stock registration requires permission from an owner or admin.</p></div>
      : <><p className={styles.intro}><span className={styles.locationName}>{location.name}</span>{location.organisationName} · {location.timeZone}<br />Register one delivery with separate batches for different printed dates or lot numbers. Closing this drawer keeps your draft until you leave the page or change restaurant.</p>
        <StockRegistrationForm key={`${location.id}-${resetKey}`} location={location} onDirtyChange={onDirtyChange} onBusyChange={onBusyChange} onViewInventory={onClose} />
      </>}
  </Dialog>;
}
