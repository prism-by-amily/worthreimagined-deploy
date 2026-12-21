import type { ReactNode } from "react";
import styles from "./redistribution.module.css";

export function RedistributionFrame({ action, children }: { action?: ReactNode; children: ReactNode }) {
  return <div className={styles.page}><div className={styles.top}><div className="app-page-heading"><h1>Redistribution</h1><p>Offer food you won’t use to people who will, and arrange its collection.</p></div>{action}</div>{children}</div>;
}
