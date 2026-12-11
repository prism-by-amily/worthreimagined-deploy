import {
  ArrowLeftRight, BrainCircuit, ChartNoAxesCombined, Clock, Handshake,
  LayoutDashboard, Package, QrCode, Settings,
} from "lucide-react";

// Enable protected destinations when ready; Redistribution is a labelled local demo.
export const appNavigation = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, available: true },
  { label: "Inventory", href: "/inventory", icon: Package, available: true },
  { label: "Expiry Management", href: "/expiry-management", icon: Clock, available: false },
  { label: "Smart Labels", href: "/smart-labels", icon: QrCode, available: false },
  { label: "Surplus Intelligence", href: "/surplus-intelligence", icon: BrainCircuit, available: false },
  { label: "Redistribution", href: "/redistribution", icon: ArrowLeftRight, available: true },
  { label: "Suppliers", href: "/suppliers", icon: Handshake, available: false },
  { label: "Analytics", href: "/analytics", icon: ChartNoAxesCombined, available: false },
  { label: "Settings", href: "/settings", icon: Settings, available: false },
] as const;
