import {
  ArrowLeftRight, BrainCircuit, ChartNoAxesCombined, Clock, Handshake,
  ClipboardCheck, History, LayoutDashboard, Package, QrCode, Settings, Users, Wheat,
  type LucideIcon,
} from "lucide-react";
import { canUse, type Access, type Area } from "@/lib/accounts/permissions";

/** `staffLabel` names the page by the job staff do there. */
export type NavItem = { label: string; staffLabel?: string; href: string; icon: LucideIcon; available: boolean; area: Area };
/** `footer` groups sit at the bottom of the menu. */
export type NavGroup = { heading: string | null; footer?: boolean; items: NavItem[] };

// Protected destinations share the restaurant and organisation context.
// Groups and their items follow the order food moves through a kitchen.
export const navigationGroups: readonly NavGroup[] = [
  { heading: null, items: [
    { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, available: true, area: "dashboard" },
  ] },
  { heading: "Stock in", items: [
    { label: "Suppliers", href: "/suppliers", icon: Handshake, available: false, area: "catalogue" },
    { label: "Inventory", staffLabel: "Deliveries", href: "/inventory", icon: Package, available: true, area: "deliveries" },
    { label: "Allergens", href: "/allergens", icon: Wheat, available: true, area: "catalogue" },
    { label: "Smart Labels", href: "/smart-labels", icon: QrCode, available: false, area: "inventory" },
  ] },
  { heading: "Count and track", items: [
    { label: "Stock Reconciliation", staffLabel: "Count stock", href: "/stock-reconciliation", icon: ClipboardCheck, available: true, area: "counts" },
    { label: "Stock Movements", staffLabel: "Waste", href: "/stock-movements", icon: History, available: true, area: "waste" },
    { label: "Consumption Analytics", href: "/analytics", icon: ChartNoAxesCombined, available: true, area: "analytics" },
  ] },
  { heading: "Reduce waste", items: [
    { label: "Expiry Management", href: "/expiry-management", icon: Clock, available: true, area: "expiry" },
    { label: "Surplus Intelligence", href: "/surplus-intelligence", icon: BrainCircuit, available: true, area: "surplus" },
    { label: "Redistribution", href: "/redistribution", icon: ArrowLeftRight, available: true, area: "redistribution" },
  ] },
  { heading: null, footer: true, items: [
    { label: "Team", href: "/team", icon: Users, available: true, area: "team" },
    { label: "Settings", href: "/settings", icon: Settings, available: false, area: "team" },
  ] },
];

/**
 * The menu for someone's access at the selected restaurant. Staff see only their
 * jobs, under their own names. The server enforces the same areas, so this only
 * keeps people away from pages they can't open.
 */
export function navigationFor(access: Access): NavGroup[] {
  if (access === "MANAGER") return [...navigationGroups];
  return navigationGroups
    .map(group => ({ ...group, items: group.items.filter(item => item.available && canUse(access, item.area)).map(item => ({ ...item, label: item.staffLabel ?? item.label })) }))
    .filter(group => group.items.length > 0);
}

/** Remembers the open menu. Read on the server so the page never jumps while loading. */
export const SIDEBAR_COOKIE = "worth_sidebar";
