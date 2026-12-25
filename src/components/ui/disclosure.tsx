"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

// Plain disclosure content uses normal Tab navigation, rather than menu roles
// that would require a separate arrow-key interaction model.
export function Disclosure({ label, trigger, children, className, onOpen }: {
  label: string;
  trigger: ReactNode;
  children: ReactNode;
  className?: string;
  onOpen?: () => void;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const details = ref.current;
    if (!details) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !details.contains(event.target)) details.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && details.open) {
        details.open = false;
        details.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, []);

  return (
    <details ref={ref} className={cn("app-disclosure", className)} onToggle={(event) => { if (event.currentTarget.open) onOpen?.(); }} onBlur={(event) => {
      if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
    }}>
      <summary className="app-icon-button" aria-label={label}>{trigger}</summary>
      <div className="app-popover">{children}</div>
    </details>
  );
}
