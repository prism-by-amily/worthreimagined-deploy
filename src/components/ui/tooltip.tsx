"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

// Portal tooltips stay visible even when the navigation rail needs to scroll.
export function Tooltip({ text, children }: {
  text: string;
  children: (descriptionId: string | undefined) => ReactNode;
}) {
  const id = useId();
  const anchor = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  function cancelDismiss() {
    if (timer.current) clearTimeout(timer.current);
  }

  function show() {
    cancelDismiss();
    const bounds = anchor.current?.getBoundingClientRect();
    if (bounds) setPosition({
      top: Math.max(24, Math.min(bounds.top + bounds.height / 2, window.innerHeight - 24)),
      left: bounds.right + 12,
    });
  }

  function dismissSoon() {
    cancelDismiss();
    // Give the pointer time to cross the gap into the tooltip itself.
    timer.current = setTimeout(() => setPosition(null), 120);
  }

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const open = position !== null;
  useEffect(() => {
    if (!open) return;
    const dismiss = () => setPosition(null);
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") dismiss(); };
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", dismiss);
    document.addEventListener("scroll", dismiss, true);
    return () => {
      document.removeEventListener("keydown", escape);
      window.removeEventListener("resize", dismiss);
      document.removeEventListener("scroll", dismiss, true);
    };
  }, [open]);

  return <>
    <div ref={anchor} className="app-tooltip-anchor" onPointerEnter={(event) => { if (event.pointerType !== "touch") show(); }}
      onPointerLeave={dismissSoon} onFocus={show} onBlur={dismissSoon}>
      {children(open ? id : undefined)}
    </div>
    {position && createPortal(
      <span id={id} role="tooltip" className="app-nav-tooltip" style={position} onPointerEnter={cancelDismiss} onPointerLeave={dismissSoon}>{text}</span>,
      document.body,
    )}
  </>;
}
