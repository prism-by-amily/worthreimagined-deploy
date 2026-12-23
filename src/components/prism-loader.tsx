import styles from "./prism-loader.module.css";

/** The small spinner inside a working button. Pages load with skeletons instead. */
export function PrismLoader({ label = "Loading…" }: { label?: string }) {
  return (
    <span className={styles.loader} role="status" aria-live="polite" aria-atomic="true">
      <svg className={styles.compactScene} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <path className={styles.compactPrism} d="M16 4L4 27H28Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
        <path className={styles.compactRay} d="M1 17H11L20 20L31 13" pathLength="1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        <circle className={styles.compactSeed} cx="3" cy="17" r="2" fill="currentColor" />
      </svg>
      <span className="sr-only">{label}</span>
    </span>
  );
}
