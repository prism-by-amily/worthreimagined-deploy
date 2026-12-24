"use client";

import type { ComponentType } from "react";
import { usePathname } from "next/navigation";
import { Menu, Plus, ScanQrCode } from "lucide-react";
import AllergensLoading from "@/app/(app)/allergens/loading";
import AnalyticsLoading from "@/app/(app)/analytics/loading";
import SampleKitchenLoading from "@/app/(app)/analytics/sample/loading";
import DashboardLoading from "@/app/(app)/dashboard/loading";
import ExpiryManagementLoading from "@/app/(app)/expiry-management/loading";
import LabelsLoading from "@/app/(app)/inventory/batches/[id]/labels/loading";
import InventoryLoading from "@/app/(app)/inventory/loading";
import ProductAllergensLoading from "@/app/(app)/inventory/products/[id]/allergens/loading";
import OpeningRuleLoading from "@/app/(app)/inventory/products/[id]/opening-rule/loading";
import RedistributionLoading from "@/app/(app)/redistribution/loading";
import StockMovementsLoading from "@/app/(app)/stock-movements/loading";
import StockReconciliationLoading from "@/app/(app)/stock-reconciliation/loading";
import SurplusIntelligenceLoading from "@/app/(app)/surplus-intelligence/loading";
import SupplierLoading from "@/app/(app)/suppliers/[id]/loading";
import SuppliersLoading from "@/app/(app)/suppliers/loading";
import TeamLoading from "@/app/(app)/team/loading";
import { Brand } from "@/components/brand";
import { PageSkeleton } from "@/components/skeleton/pages";
import { Bone, skeletonStyles as bones } from "@/components/skeleton/skeleton";
import { Button } from "@/components/ui/button";
import { navigationGroups } from "@/lib/app-navigation";
import { AccessContext } from "./access-context";

const pages: Record<string, ComponentType> = {
  "/dashboard": DashboardLoading, "/inventory": InventoryLoading, "/stock-movements": StockMovementsLoading, "/stock-reconciliation": StockReconciliationLoading,
  "/analytics": AnalyticsLoading, "/analytics/sample": SampleKitchenLoading, "/expiry-management": ExpiryManagementLoading,
  "/surplus-intelligence": SurplusIntelligenceLoading, "/surplus-intelligence/sample": SurplusIntelligenceLoading, "/redistribution": RedistributionLoading, "/team": TeamLoading, "/allergens": AllergensLoading, "/suppliers": SuppliersLoading,
};

const recordPages: [RegExp, ComponentType][] = [
  [/^\/inventory\/batches\/[^/]+\/labels$/, LabelsLoading], [/^\/inventory\/products\/[^/]+\/opening-rule$/, OpeningRuleLoading],
  [/^\/inventory\/products\/[^/]+\/allergens$/, ProductAllergensLoading], [/^\/suppliers\/[^/]+$/, SupplierLoading],
];

/** The workspace frame at its real size, so the header and menu stay put when they fill in. */
export function AppShellSkeleton({ expanded = false }: { expanded?: boolean }) {
  const path = usePathname();
  const Page = pages[path] ?? recordPages.find(([pattern]) => pattern.test(path))?.[1] ?? PageSkeleton;
  return <div className="app-shell" data-sidebar={expanded ? "expanded" : "collapsed"}>
    <header className="app-topbar">
      <div className="app-topbar-brand"><span className="app-icon-button app-mobile-menu" aria-hidden="true"><Menu size={21} /></span><Brand withIcon /></div>
      <div className="app-topbar-search" aria-hidden="true"><span className={`app-search-trigger ${bones.control}`} /></div>
      <div className="app-topbar-location" aria-hidden="true"><span className={`app-location ${bones.control}`}><Bone w={190} h={1} /></span></div>
      <div className="app-topbar-actions" aria-hidden="true"><Button disabled tabIndex={-1} className={bones.control}><Plus size={17} />Add stock</Button><Button disabled tabIndex={-1} className={`app-scan-stock ${bones.control}`}><ScanQrCode size={18} /><span>Scan QR</span></Button></div>
      <div className="app-topbar-account" aria-hidden="true"><span className={`app-icon-button ${bones.control}`} /><span className={`app-avatar ${bones.control}`} /></div>
    </header>
    <aside className="app-sidebar" aria-hidden="true"><div className="app-sidebar-content">
      <div className="app-sidebar-header"><Bone h={44} r={22} /></div>
      <div className="app-navigation"><ul>{navigationGroups.map(({ heading, footer, items }) => <li key={items[0].href} className="app-nav-group" data-footer={footer || undefined}>
        {heading && <span className="app-nav-heading" />}<ul>{items.map(item => <li key={item.href}><Bone h={expanded ? 42 : 44} r={expanded ? 12 : 22} /></li>)}</ul>
      </li>)}</ul></div>
    </div></aside>
    <div className="app-workspace"><main id="main" tabIndex={-1} className="app-main"><AccessContext value={null}><Page /></AccessContext></main></div>
  </div>;
}
