"use client";

import { useEffect, useId, useState } from "react";
import { Search } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";

export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const id = useId();

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      // Do not steal typing shortcuts or open a second modal over navigation.
      if (event.key.toLowerCase() !== "k" || (!event.metaKey && !event.ctrlKey) || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      setOpen(true);
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);

  return (
    <>
      <button type="button" className="app-search-trigger" aria-label="Search products, stock batches and suppliers" aria-haspopup="dialog" aria-expanded={open} aria-controls={id} onClick={() => setOpen(true)}>
        <Search size={18} strokeWidth={1.7} aria-hidden="true" /><span>Search products, batches, suppliers...</span><kbd>⌘ / Ctrl K</kbd>
      </button>
      <Dialog id={id} title="Search your workspace" open={open} onClose={() => setOpen(false)}>
        <p className="app-dialog-description" id={`${id}-description`}>Find products, stock batches and suppliers in one place.</p>
        <label className="sr-only" htmlFor={`${id}-input`}>Search products, stock batches and suppliers</label>
        <div className="app-search-field"><Search size={18} aria-hidden="true" /><input id={`${id}-input`} type="search" disabled placeholder="Search coming soon" aria-describedby={`${id}-description ${id}-availability`} /></div>
        <div className="app-availability" id={`${id}-availability`}><span className="app-eyebrow">Coming soon</span><p>Your workspace search will appear here when it’s available.</p></div>
      </Dialog>
    </>
  );
}
