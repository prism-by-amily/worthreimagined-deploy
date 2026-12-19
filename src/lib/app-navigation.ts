import {
  ArrowLeftRight, BrainCircuit, ChartNoAxesCombined, Clock, Handshake,
  ClipboardCheck, History, LayoutDashboard, Package, QrCode, Settings,
} from "lucide-react";

// Protected destinations share the restaurant and organisation context.
// Groups and their items follow the order food moves through a kitchen.
export const navigationGroups = [
  { heading: null, items: [
    { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, available: true },
  ] },
  { heading: "Stock in", items: [
    { label: "Suppliers", href: "/suppliers", icon: Handshake, available: false },
    { label: "Inventory", href: "/inventory", icon: Package, available: true },
    { label: "Smart Labels", href: "/smart-labels", icon: QrCode, available: false },
  ] },
  { heading: "Count and track", items: [
    { label: "Stock Reconciliation", href: "/stock-reconciliation", icon: ClipboardCheck, available: true },
    { label: "Stock Movements", href: "/stock-movements", icon: History, available: true },
    { label: "Consumption Analytics", href: "/analytics", icon: ChartNoAxesCombined, available: true },
  ] },
  { heading: "Reduce waste", items: [
    { label: "Expiry Management", href: "/expiry-management", icon: Clock, available: true },
    { label: "Surplus Intelligence", href: "/surplus-intelligence", icon: BrainCircuit, available: true },
    { label: "Redistribution", href: "/redistribution", icon: ArrowLeftRight, available: true },
  ] },
  // Kept at the bottom of the menu.
  { heading: null, items: [
    { label: "Settings", href: "/settings", icon: Settings, available: false },
  ] },
] as const;

/** Remembers the open menu. Read on the server so the page never jumps while loading. */
export const SIDEBAR_COOKIE = "worth_sidebar";
