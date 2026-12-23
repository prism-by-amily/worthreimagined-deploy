import type { ReactNode } from "react";
import styles from "./skeleton.module.css";

export { styles as skeletonStyles };
export const times = (count: number) => Array.from({ length: count }, (_, index) => index);

export function Bone({ w = "100%", h = 12, r = 6 }: { w?: number | string; h?: number; r?: number | string }) {
  return <span className={styles.bone} style={{ width: w, height: h, borderRadius: r }} />;
}

/** A title over a smaller line, as most rows and cards have. */
export function Lines({ w = "70%", small = "45%", h = 14, className }: { w?: number | string; small?: number | string; h?: number; className?: string }) {
  return <span className={className}><span className={styles.lines}><Bone w={w} h={h} /><Bone w={small} h={10} /></span></span>;
}

/** Screen readers hear one short message; the placeholder shapes are hidden from them. */
export function Loading({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return <div data-skeleton="" aria-busy="true" className={className}>
    <p className="sr-only" role="status">{label}</p>
    <div className={styles.region} aria-hidden="true">{children}</div>
  </div>;
}

/** For titles that depend on the record being opened. */
export function HeadingBones() {
  return <div className="app-page-heading" aria-hidden="true"><Bone w="min(320px, 70%)" h={40} r={10} /><div style={{ marginTop: 18 }}><Bone w="min(460px, 90%)" h={14} /></div></div>;
}
