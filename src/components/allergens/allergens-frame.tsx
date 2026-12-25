import type { ReactNode } from "react";
import styles from "./allergens.module.css";

export function AllergensFrame({ children }: { children: ReactNode }) {
  return <div className={styles.page}><div className="app-page-heading"><h1>Allergens</h1><p>What each product’s label says, and which batches it was read on. Food can’t be offered until both are checked.</p></div>{children}</div>;
}
