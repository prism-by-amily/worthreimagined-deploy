"use client";

import { Bell, Menu, Plus, ScanQrCode } from "lucide-react";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { GlobalSearch } from "./global-search";
import { LocationSelector } from "./location-selector";
import { UserMenu, type ShellUser } from "./user-menu";
import type { InventoryBootstrap } from "@/lib/inventory/types";

export function Topbar({ user, bootstrap, mobileOpen, onOpenNavigation, onAddStock, onSelectLocation, selectionBusy, selectionError }: {
  user: ShellUser; bootstrap: InventoryBootstrap; mobileOpen: boolean; onOpenNavigation: () => void; onAddStock: () => void;
  onSelectLocation: (id: string) => void; selectionBusy: boolean; selectionError: string;
}) {
  return (
    <header className="app-topbar">
      <div className="app-topbar-brand"><button type="button" className="app-icon-button app-mobile-menu" aria-label="Open navigation" aria-haspopup="dialog" aria-expanded={mobileOpen} aria-controls="mobile-sidebar" onClick={onOpenNavigation}><Menu size={21} aria-hidden="true" /></button><Brand withIcon /></div>
      <div className="app-topbar-search"><GlobalSearch /></div>
      <div className="app-topbar-location"><LocationSelector locations={bootstrap.locations} selectedId={bootstrap.selectedId} onSelect={onSelectLocation} loading={selectionBusy} error={selectionError} available={bootstrap.available} /></div>
      <div className="app-topbar-actions" role="group" aria-label="Stock tools" aria-describedby="stock-action-availability">
        <Button type="button" className="app-add-stock" onClick={onAddStock} aria-haspopup="dialog" aria-controls="add-stock"><Plus size={17} aria-hidden="true" />Add stock</Button>
        <Button disabled variant="outline" className="app-scan-stock" title="QR scanning is coming soon" aria-label="Scan QR" aria-describedby="stock-action-availability"><ScanQrCode size={18} aria-hidden="true" /><span>Scan QR</span></Button>
        <span id="stock-action-availability" className="app-action-note">QR scanning coming soon</span>
      </div>
      <div className="app-topbar-account">
        <Disclosure label="Notifications" trigger={<Bell size={20} strokeWidth={1.7} aria-hidden="true" />}>
          <h2 className="app-popover-title">Notifications</h2><p className="app-popover-copy">Expiry alerts and workspace updates are coming soon.</p>
        </Disclosure>
        <UserMenu user={user} />
      </div>
    </header>
  );
}
