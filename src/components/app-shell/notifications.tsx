"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BadgeCheck, Bell, CalendarClock, CalendarX2, Check, ChevronRight, CircleHelp, ClipboardCheck, ClipboardList, TriangleAlert, Wheat } from "lucide-react";
import { inventoryRequest, REQUEST_SAVED_EVENT } from "@/components/inventory/client-api";
import { Bone, Lines, Loading, times } from "@/components/skeleton/skeleton";
import { useStockRefresh } from "@/components/stock/use-stock-refresh";
import { Disclosure } from "@/components/ui/disclosure";
import type { Notice, Notifications as Data } from "@/lib/notifications/notifications";
import styles from "./notifications.module.css";

const icons: Record<Notice["kind"], typeof Bell> = { expired: CalendarX2, "use-by": CalendarClock, allergens: Wheat, approval: ClipboardCheck, plan: ClipboardList, count: ClipboardCheck, quality: BadgeCheck, undated: CircleHelp };
/** Moving between pages quickly doesn't ask again each time. */
const PAGE_GAP = 30_000;

/** Give it a key per restaurant, so one kitchen's jobs never show under another's name. */
export function Notifications({ selected }: { selected: boolean }) {
  const path = usePathname();
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0), askedAt = useRef(0), timer = useRef<number>(undefined);

  const load = useCallback(async () => {
    const request = ++latest.current;
    askedAt.current = Date.now();
    try {
      const next = await inventoryRequest<Data>("/api/notifications");
      if (request === latest.current) { setData(next); setFailed(false); }
    } catch {
      // An old list could hide something new, so say it couldn't be loaded instead.
      if (request === latest.current) { setData(null); setFailed(true); }
    }
  }, []);
  // One change can raise several events; ask once.
  const refresh = useCallback(() => {
    if (!selected) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void load(), 200);
  }, [load, selected]);

  useStockRefresh(refresh);
  useEffect(() => { if (Date.now() - askedAt.current > PAGE_GAP) refresh(); }, [path, refresh]);
  useEffect(() => {
    window.addEventListener(REQUEST_SAVED_EVENT, refresh);
    return () => { window.removeEventListener(REQUEST_SAVED_EVENT, refresh); window.clearTimeout(timer.current); };
  }, [refresh]);
  // A kitchen screen left on overnight still changes when dates pass at midnight.
  const refreshAt = data?.refreshAt;
  useEffect(() => {
    if (!refreshAt) return;
    const midnight = window.setTimeout(refresh, Math.max(1000, Date.parse(refreshAt) - Date.now() + 1000));
    return () => window.clearTimeout(midnight);
  }, [refreshAt, refresh]);

  const count = data?.items.length ?? 0;
  const label = !selected ? "Notifications" : count ? `Notifications, ${count} to do` : failed || data?.missing.length ? "Notifications, couldn’t load everything" : "Notifications";
  return <Disclosure label={label} onOpen={refresh} className={styles.bell} trigger={<>
    <Bell size={20} strokeWidth={1.7} aria-hidden="true" />
    {count > 0 && <span className={styles.badge} aria-hidden="true">{count}</span>}
  </>}>
    <div className={styles.head}><h2 className="app-popover-title">Notifications</h2>{count > 0 && <span>{count} to do</span>}</div>
    {!selected ? <p className="app-popover-copy">Choose a restaurant to see what needs doing there.</p>
      : failed ? <p className={styles.missing} role="status"><TriangleAlert size={16} aria-hidden="true" /><span>We couldn’t load your notifications. <button type="button" onClick={refresh}>Try again</button></span></p>
      : !data ? <Loading label="Loading notifications…"><div className={styles.list}>{times(3).map((row) => <div key={row} className={styles.waiting}><Bone w={36} h={36} r={12} /><Lines w={170} small={120} /></div>)}</div></Loading>
      : <div data-handoff="">
        {count > 0 && <ul className={styles.list}>{data.items.map(({ kind, urgent: now, title, detail, href }) => { const Icon = icons[kind]; return <li key={kind}>
          <Link href={href} data-urgent={now || undefined} onClick={(event) => { const details = event.currentTarget.closest("details"); if (details) details.open = false; }}>
            <span className={styles.icon}><Icon size={18} strokeWidth={1.8} aria-hidden="true" /></span><span><strong>{title}</strong><small>{detail}</small></span><ChevronRight size={16} aria-hidden="true" />
          </Link></li>; })}</ul>}
        {!count && !data.missing.length && <p className={styles.clear}><Check size={18} aria-hidden="true" />You’re up to date. Nothing needs attention right now.</p>}
        {data.missing.length > 0 && <p className={styles.missing} role="status"><TriangleAlert size={16} aria-hidden="true" /><span>We couldn’t load {data.missing.join(" and ")}. <button type="button" onClick={refresh}>Try again</button></span></p>}
      </div>}
  </Disclosure>;
}
