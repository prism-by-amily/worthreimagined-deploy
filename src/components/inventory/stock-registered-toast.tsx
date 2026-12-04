"use client";

import { useEffect, useState } from "react";
import { CircleCheck, X } from "lucide-react";
import styles from "./stock-form.module.css";

export function StockRegisteredToast() {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timeout = window.setTimeout(() => setVisible(false), 6000);
    return () => window.clearTimeout(timeout);
  }, []);

  if (!visible) return null;
  // Keep this inside the dialog so it remains above the native modal backdrop.
  return <div className={styles.toast} role="status" aria-live="polite" aria-atomic="true">
    <CircleCheck size={22} aria-hidden="true" />
    <span><strong>Stock registered</strong><span>Your delivery has been saved.</span></span>
    <button type="button" aria-label="Dismiss notification" onClick={() => setVisible(false)}><X size={18} aria-hidden="true" /></button>
  </div>;
}
