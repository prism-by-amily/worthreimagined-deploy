import {
  ArrowLeftRight, BrainCircuit, ChartNoAxesCombined, Clock, Handshake,
  ClipboardCheck, History, LayoutDashboard, Package, QrCode, Settings,
} from "lucide-react";

// Protected destinations share the restaurant and organisation context.
export const appNavigation = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, available: true },
  { label: "Inventory", href: "/inventory", icon: Package, available: true },
  { label: "Stock Movements", href: "/stock-movements", icon: History, available: true },
  { label: "Stock Reconciliation", href: "/stock-reconciliation", icon: ClipboardCheck, available: true },
  { label: "Expiry Management", href: "/expiry-management", icon: Clock, available: true },
  { label: "Smart Labels", href: "/smart-labels", icon: QrCode, available: false },
  { label: "Surplus Intelligence", href: "/surplus-intelligence", icon: BrainCircuit, available: false },
  { label: "Redistribution", href: "/redistribution", icon: ArrowLeftRight, available: true },
  { label: "Suppliers", href: "/suppliers", icon: Handshake, available: false },
  { label: "Consumption Analytics", href: "/analytics", icon: ChartNoAxesCombined, available: true },
  { label: "Settings", href: "/settings", icon: Settings, available: false },
] as const;
