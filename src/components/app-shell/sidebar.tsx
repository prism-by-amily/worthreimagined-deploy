"use client";

import { useId } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Brand } from "@/components/brand";
import { Tooltip } from "@/components/ui/tooltip";
import { navigationFor } from "@/lib/app-navigation";
import type { Access } from "@/lib/accounts/permissions";
import { cn } from "@/lib/utils";

export function Sidebar({ access = "MANAGER", mobile = false, expanded = false, drawerOpen = false, onNavigate, onToggle, onOpenDrawer }: {
  access?: Access;
  mobile?: boolean;
  expanded?: boolean;
  drawerOpen?: boolean;
  onNavigate?: () => void;
  onToggle?: () => void;
  onOpenDrawer?: () => void;
}) {
  const pathname = usePathname();
  // A product's allergen page belongs to Allergens, although its address sits under Inventory.
  const place = /^\/inventory\/products\/[^/]+\/allergens$/.test(pathname) ? "/allergens" : pathname;
  const id = useId();
  const ToggleIcon = expanded ? PanelLeftClose : PanelLeftOpen;
  return (
    <div className={cn("app-sidebar-content", mobile && "app-sidebar-mobile")}>
      {mobile ? <div className="app-sidebar-brand"><Brand withIcon /></div> : (
        <div className="app-sidebar-header">
          {/* CSS shows one of these: wide screens grow the rail, narrower ones open the drawer. */}
          <div className="app-sidebar-toggle"><Tooltip text={expanded ? "Collapse menu" : "Expand menu"}>{(descriptionId) =>
            <button type="button" className="app-nav-item" onClick={onToggle} aria-label={expanded ? "Collapse menu" : "Expand menu"} aria-expanded={expanded} aria-controls="desktop-navigation" aria-describedby={descriptionId}>
              <ToggleIcon size={20} strokeWidth={1.7} aria-hidden="true" /><span className="app-nav-label">Collapse menu</span>
            </button>}</Tooltip></div>
          <div className="app-sidebar-open"><Tooltip text="Open menu">{(descriptionId) =>
            <button type="button" className="app-nav-item" onClick={onOpenDrawer} aria-label="Open menu" aria-haspopup="dialog" aria-expanded={drawerOpen} aria-controls="mobile-sidebar" aria-describedby={descriptionId}>
              <PanelLeftOpen size={20} strokeWidth={1.7} aria-hidden="true" />
            </button>}</Tooltip></div>
        </div>
      )}
      <nav id={mobile ? "mobile-navigation" : "desktop-navigation"} aria-label="Main navigation" className="app-navigation">
        <ul>
          {navigationFor(access).map(({ heading, footer, items }, index) => (
            <li key={items[0].href} className="app-nav-group" data-footer={footer || undefined}>
              {heading && <span id={`${id}-${index}`} className="app-nav-heading">{heading}</span>}
              <ul aria-labelledby={heading ? `${id}-${index}` : undefined}>
                {items.map(({ label, href, icon: Icon, available }) => {
                  const active = place === href || place.startsWith(`${href}/`);
                  const content = <><Icon size={20} strokeWidth={1.7} aria-hidden="true" /><span className="app-nav-label">{label}</span>{!available && <span className="app-nav-soon">Soon</span>}</>;
                  const renderItem = (descriptionId?: string) => available ? (
                    <Link href={href} onClick={onNavigate} aria-current={active ? "page" : undefined} className="app-nav-item" aria-label={label} aria-describedby={descriptionId}>{content}</Link>
                  ) : (
                    <button type="button" aria-disabled="true" aria-label={`${label}, coming soon`} aria-describedby={descriptionId} className="app-nav-item app-nav-unavailable">{content}</button>
                  );
                  return <li key={href}>{mobile ? renderItem() : <Tooltip text={available ? label : `${label} · Coming soon`}>{renderItem}</Tooltip>}</li>;
                })}
              </ul>
            </li>
          ))}
        </ul>
      </nav>
      {mobile && <p className="app-sidebar-note">See potential.<br />Create opportunity.</p>}
    </div>
  );
}
