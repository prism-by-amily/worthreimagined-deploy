"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@/components/ui/dialog";
import { AccessContext } from "./access-context";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import type { ShellUser } from "./user-menu";
import type { InventoryBootstrap } from "@/lib/inventory/types";
import { AddStockDrawer } from "@/components/inventory/add-stock-drawer";
import { ADD_STOCK_EVENT } from "@/components/inventory/staff-deliveries";
import { inventoryRequest, messageFor } from "@/components/inventory/client-api";
import { SIDEBAR_COOKIE } from "@/lib/app-navigation";

function rememberSidebar(expanded: boolean) {
  document.cookie = `${SIDEBAR_COOKIE}=${expanded ? "expanded" : "collapsed"}; path=/; max-age=31536000; samesite=lax`;
}

export function AppShell({ user, bootstrap, sidebarExpanded = false, children }: { user: ShellUser; bootstrap: InventoryBootstrap; sidebarExpanded?: boolean; children: ReactNode }) {
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [expanded, setExpanded] = useState(sidebarExpanded);
  const [stockOpen, setStockOpen] = useState(false);
  const [draftDirty, setDraftDirty] = useState(false);
  const [stockBusy, setStockBusy] = useState(false);
  const [draftResetKey, setDraftResetKey] = useState(0);
  const [selecting, setSelecting] = useState(false);
  const [selectionError, setSelectionError] = useState("");
  // The menu follows the selected restaurant. With none chosen, staff everywhere still get the staff menu.
  const selected = bootstrap.locations.find(option => option.id === bootstrap.selectedId);
  const access = selected?.access ?? (bootstrap.locations.length && bootstrap.locations.every(option => option.access === "STAFF") ? "STAFF" : "MANAGER");

  async function selectLocation(id: string) {
    if (selecting || stockBusy || id === bootstrap.selectedId) return;
    if (draftDirty && !window.confirm("Changing restaurants will discard your unsaved stock draft. Continue?")) return;
    setSelecting(true); setSelectionError("");
    try {
      await inventoryRequest("/api/active-location", { method: "PUT", body: JSON.stringify({ locationId: id }) });
      setDraftDirty(false); setDraftResetKey((value) => value + 1); router.refresh();
    } catch (cause) { setSelectionError(messageFor(cause)); }
    finally { setSelecting(false); }
  }

  useEffect(() => {
    // Matches the width in globals.css where the rail can expand in place.
    const mobile = window.matchMedia("(max-width: 1279px)");
    function syncViewport() {
      if (!mobile.matches) setMobileOpen(false);
    }
    syncViewport();
    mobile.addEventListener("change", syncViewport);
    return () => {
      mobile.removeEventListener("change", syncViewport);
    };
  }, []);

  useEffect(() => {
    // Pages without their own drawer (the staff Deliveries page) ask the shell to open it.
    function openStock() { setStockOpen(true); }
    window.addEventListener(ADD_STOCK_EVENT, openStock);
    return () => window.removeEventListener(ADD_STOCK_EVENT, openStock);
  }, []);

  function toggleSidebar() {
    setExpanded(!expanded);
    rememberSidebar(!expanded);
  }

  return (
    <div className="app-shell" data-sidebar={expanded ? "expanded" : "collapsed"}>
      <Topbar user={user} bootstrap={bootstrap} mobileOpen={mobileOpen} onOpenNavigation={() => setMobileOpen(true)} onAddStock={() => setStockOpen(true)} onSelectLocation={selectLocation} selectionBusy={selecting || stockBusy || stockOpen} selectionError={selectionError} />
      <aside className="app-sidebar" aria-label="Workspace sidebar"><Sidebar access={access} expanded={expanded} drawerOpen={mobileOpen} onToggle={toggleSidebar} onOpenDrawer={() => setMobileOpen(true)} /></aside>
      <div className="app-workspace">
        <main id="main" tabIndex={-1} className="app-main"><AccessContext value={access}>{children}</AccessContext></main>
        <footer className="app-footer"><span>Worth Reimagined</span><span>See potential. Create opportunity.</span></footer>
      </div>
      <Dialog id="mobile-sidebar" title="Your workspace" className="app-mobile-drawer" open={mobileOpen} onClose={() => setMobileOpen(false)}>
        <Sidebar access={access} mobile onNavigate={() => setMobileOpen(false)} />
      </Dialog>
      <AddStockDrawer open={stockOpen} onClose={() => setStockOpen(false)} bootstrap={bootstrap} resetKey={draftResetKey} onDirtyChange={setDraftDirty} onBusyChange={setStockBusy} />
    </div>
  );
}
