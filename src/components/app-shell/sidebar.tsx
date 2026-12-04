"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Brand } from "@/components/brand";
import { Tooltip } from "@/components/ui/tooltip";
import { appNavigation } from "@/lib/app-navigation";
import { cn } from "@/lib/utils";

export function Sidebar({ mobile = false, onNavigate }: {
  mobile?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  return (
    <div className={cn("app-sidebar-content", mobile && "app-sidebar-mobile")}>
      {mobile && <div className="app-sidebar-brand"><Brand withIcon /></div>}
      <nav id={mobile ? "mobile-navigation" : "desktop-navigation"} aria-label="Main navigation" className="app-navigation">
        <ul>
          {appNavigation.map(({ label, href, icon: Icon, available }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            const content = <><Icon size={20} strokeWidth={1.7} aria-hidden="true" /><span className="app-nav-label">{label}</span></>;
            const renderItem = (descriptionId?: string) => available ? (
              <Link href={href} onClick={onNavigate} aria-current={active ? "page" : undefined} className="app-nav-item" aria-label={label} aria-describedby={descriptionId}>{content}</Link>
            ) : (
              <button type="button" aria-disabled="true" aria-label={`${label}, coming soon`} aria-describedby={descriptionId} className="app-nav-item app-nav-unavailable">{content}</button>
            );
            return (
              <li key={href} className={cn(label === "Settings" && "app-nav-settings")}>
                {mobile ? renderItem() : <Tooltip text={available ? label : `${label} · Coming soon`}>{renderItem}</Tooltip>}
              </li>
            );
          })}
        </ul>
      </nav>
      {mobile && <p className="app-sidebar-note">See potential.<br />Create opportunity.</p>}
    </div>
  );
}
