export function WhiskLoader({ label = "Loading…", large = false }: { label?: string; large?: boolean }) {
  return (
    <span className={`whisk-loader${large ? " whisk-loader-large" : ""}`} role="status" aria-live="polite">
      <svg viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <g className="whisk-tool" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M47 11L51 7C53 5 57 9 55 11L43 28L38 24L47 11Z" fill="currentColor" />
          <path d="M39 25C28 24 18 37 23 43C29 51 44 38 42 28" />
          <path d="M39 25C34 29 25 39 26 43C30 43 39 33 42 28M39 25L26 43" />
        </g>
        <path d="M16 47H64C62 61 54 68 40 68C26 68 18 61 16 47Z" fill="currentColor" fillOpacity=".08" stroke="currentColor" strokeWidth="2.3" strokeLinejoin="round" />
        <path d="M30 72H50" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
        <circle className="whisk-splash whisk-splash-one" cx="17" cy="37" r="2" fill="currentColor" />
        <circle className="whisk-splash whisk-splash-two" cx="58" cy="36" r="1.7" fill="currentColor" />
        <circle className="whisk-splash whisk-splash-three" cx="62" cy="42" r="1.3" fill="currentColor" />
      </svg>
      <span className={large ? "whisk-caption" : "sr-only"}>{label}</span>
    </span>
  );
}
