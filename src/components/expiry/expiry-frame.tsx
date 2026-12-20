import type { ReactNode } from "react";
import styles from "./expiry.module.css";

export function ExpiryFrame({ children }: { children: ReactNode }) {
  return <div className={styles.page}><div className="app-page-heading"><p className="app-eyebrow">What to use first</p><h1>Expiry Management</h1><p>See which stock is close to its printed date, and plan what to do with it.</p></div>{children}</div>;
}
