import type { ReactNode } from "react";
import styles from "./suppliers.module.css";

export function SuppliersFrame({ children }: { children: ReactNode }) {
  return <div className={styles.page}><div className="app-page-heading"><h1>Suppliers</h1><p>Who delivers your food, when they are due, how to reach them, and what went wrong with their deliveries here.</p></div>{children}</div>;
}
