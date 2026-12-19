import type { ReactNode } from "react";
import styles from "./surplus.module.css";

export function SurplusFrame({ children }: { children: ReactNode }) {
  return <div className={styles.page}><div className="app-page-heading"><p className="app-eyebrow">Before it goes to waste</p><h1>Surplus Intelligence</h1><p>See what will be left over, and how much your kitchen can safely let go.</p></div>{children}</div>;
}
