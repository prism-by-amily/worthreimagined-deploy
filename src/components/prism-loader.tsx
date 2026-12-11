import { useId } from "react";
import styles from "./prism-loader.module.css";

type PrismLoaderProps = {
  label?: string;
  large?: boolean;
};

export function PrismLoader({ label = "Loading…", large = false }: PrismLoaderProps) {
  const id = useId();

  return (
    <span className={`${styles.loader}${large ? ` ${styles.large}` : ""}`} role="status" aria-live="polite" aria-atomic="true">
      {large ? (
        <svg className={styles.scene} viewBox="0 0 360 180" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id={`${id}-glass`} x1="122" y1="50" x2="225" y2="141" gradientUnits="userSpaceOnUse">
              <stop stopColor="#fffef9" stopOpacity=".8" />
              <stop offset=".48" stopColor="#dbe7dc" stopOpacity=".28" />
              <stop offset="1" stopColor="#95b5a1" stopOpacity=".32" />
            </linearGradient>
            <linearGradient id={`${id}-edge`} x1="180" y1="31" x2="247" y2="140" gradientUnits="userSpaceOnUse">
              <stop stopColor="#e7d4b5" stopOpacity=".6" />
              <stop offset=".5" stopColor="#fffef9" stopOpacity=".75" />
              <stop offset="1" stopColor="#9ab4a3" stopOpacity=".4" />
            </linearGradient>
            <radialGradient id={`${id}-halo`}>
              <stop stopColor="#d5bd8b" stopOpacity=".28" />
              <stop offset="1" stopColor="#d5bd8b" stopOpacity="0" />
            </radialGradient>
          </defs>

          <ellipse className={styles.halo} cx="182" cy="103" rx="96" ry="71" fill={`url(#${id}-halo)`} />
          <ellipse cx="180" cy="153" rx="78" ry="6" fill="#234b36" fillOpacity=".035" />
          <path className={styles.guide} d="M24 96H139M253 96H336" strokeDasharray="2 7" />

          <g strokeLinecap="round" strokeWidth="1.2">
            <path className={`${styles.ray} ${styles.amberRay}`} pathLength="1" d="M145 96L205 106C237 106 253 80 286 78" />
            <path className={`${styles.ray} ${styles.sageRay}`} pathLength="1" d="M145 96L205 106C238 106 257 92 286 86" />
            <path className={`${styles.ray} ${styles.greenRay}`} pathLength="1" d="M145 96L205 106C238 112 261 104 286 94" />
          </g>

          <g className={styles.matter}>
            <path className={styles.form} d="M-14 13C-19 0 -10 -18 18 -18C19 -2 12 15 -3 17C-7 17 -11 16 -14 13C-14 13 -14 13 -14 13Z" />
            <path className={styles.vein} d="M-14 13C-8 6 0-2 10-10M-5 4L-6-4M1-2L8-1" strokeLinecap="round" strokeLinejoin="round" />
          </g>

          <g strokeLinejoin="round" strokeWidth=".85">
            <path d="M171 30L190 22L250 136L231 144Z" fill={`url(#${id}-edge)`} stroke="#94a28c" strokeOpacity=".48" />
            <path d="M171 30L111 144H231Z" fill={`url(#${id}-glass)`} stroke="#708b76" strokeOpacity=".65" />
            <path d="M171 30L171 119L111 144M171 119L231 144" stroke="#8da18c" strokeOpacity=".22" />
            <path d="M178 34L232 135M118 140H220" stroke="#fffef9" strokeOpacity=".85" />
            <path className={styles.edgeLight} d="M111 144L171 30L231 144" stroke="#fffdf0" strokeWidth="2" strokeLinecap="round" />
          </g>

          <g className={styles.sparks} fill="#b59058">
            <circle cx="259" cy="61" r="1.7" />
            <circle cx="278" cy="122" r="1.2" />
            <path d="M318 53V59M315 56H321" stroke="#96ac83" strokeWidth=".9" strokeLinecap="round" />
          </g>
        </svg>
      ) : (
        <svg className={styles.compactScene} viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <path className={styles.compactPrism} d="M16 4L4 27H28Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
          <path className={styles.compactRay} d="M1 17H11L20 20L31 13" pathLength="1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle className={styles.compactSeed} cx="3" cy="17" r="2" fill="currentColor" />
        </svg>
      )}
      {large && (
        <span className={styles.copy} aria-hidden="true">
          <span className={styles.eyebrow}>Worth Reimagined</span>
          <span className={styles.caption}>Potential, reimagined.</span>
          <span className={styles.detail}>{label}</span>
        </span>
      )}
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function PrismLoadingScreen({ label = "Loading…" }: { label?: string }) {
  return <main id="main" className={styles.screen}><PrismLoader large label={label} /></main>;
}
