import Link from "next/link";
import { ArrowDownRight, ArrowRight, ArrowUpRight, CircleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { KpiDisplayState } from "@/lib/dashboard/types";
import styles from "./dashboard-kpis.module.css";

export type KpiCardProps = {
  id: string;
  title: string;
  description: string;
  icon: LucideIcon;
  display: KpiDisplayState;
  // Supply a destination only after the protected route actually exists.
  href?: string;
};

export function KpiCard({ id, title, description, icon: Icon, display, href }: KpiCardProps) {
  const ready = display.state === "ready" || display.state === "empty";
  const trend = ready ? display.trend : undefined;
  const status = ready ? display.status : undefined;
  const TrendIcon = trend?.direction === "up" ? ArrowUpRight : trend?.direction === "down" ? ArrowDownRight : ArrowRight;
  const content = <>
    <div className={styles.cardHeading}><h3 id={`${id}-title`}>{title}</h3><span className={styles.icon}><Icon size={19} strokeWidth={1.7} aria-hidden="true" /></span></div>
    <div className={styles.valueSlot}>
      {ready ? <p className={styles.value}>{display.value}</p>
        : display.state === "loading" ? <><span className={cn(styles.skeleton, styles.valueSkeleton)} aria-hidden="true" /><span className="sr-only">Loading</span></>
        : display.state === "unavailable" ? <p className={styles.unavailable}>{display.label}</p>
        : <p className={styles.unavailable}><CircleAlert size={17} aria-hidden="true" />Unable to load</p>}
    </div>
    <p id={`${id}-description`} className={styles.description}>
      {display.state === "loading" ? <span className={cn(styles.skeleton, styles.descriptionSkeleton)} aria-hidden="true" /> : display.state === "error" ? display.message : description}
    </p>
    <div className={styles.metadata}>
      {trend && <span className={styles.trend} data-sentiment={trend.sentiment}><TrendIcon size={14} aria-hidden="true" /><span>{trend.label}</span><span className="sr-only"> — {trend.sentiment} trend</span></span>}
      {status && <span className={styles.status} data-tone={status.tone}>{status.label}</span>}
    </div>
  </>;

  const attributes = {
    className: cn(styles.card, ready && href && styles.linked),
    "aria-labelledby": `${id}-title`,
    "aria-describedby": `${id}-description`,
    "aria-busy": display.state === "loading",
    "data-state": display.state,
  };
  return ready && href ? <Link href={href} {...attributes}>{content}</Link> : <article {...attributes}>{content}</article>;
}
