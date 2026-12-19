"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export function Dialog({ open, onClose, id, title, className, children }: {
  open: boolean;
  onClose: () => void;
  id: string;
  title: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // Callers often drop the content as they close. Keep the last view until the closing animation ends.
  const [kept, setKept] = useState({ title, children });
  const [wasOpen, setWasOpen] = useState(open);
  const [leaving, setLeaving] = useState(false);
  if (open !== wasOpen) { setWasOpen(open); setLeaving(!open); }
  if (open && (kept.title !== title || kept.children !== children)) setKept({ title, children });
  const view = leaving ? kept : { title, children };

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!open) {
      if (dialog.open) dialog.close();
      let current = true;
      void Promise.allSettled(dialog.getAnimations().map(animation => animation.finished)).then(() => { if (current) setLeaving(false); });
      return () => { current = false; };
    }
    if (!dialog.open) dialog.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Native modal dialogs trap focus, make the background inert and restore focus.
    return () => { document.body.style.overflow = previousOverflow; };
  }, [open]);

  return (
    <dialog ref={ref} id={id} aria-labelledby={`${id}-title`} className={cn("app-dialog", className)}
      onClose={onClose}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
      }}>
      <div className="app-dialog-heading">
        <h2 id={`${id}-title`}>{view.title}</h2>
        <button type="button" className="app-icon-button" onClick={onClose} aria-label={`Close ${title.toLowerCase()}`}><X size={20} aria-hidden="true" /></button>
      </div>
      {view.children}
    </dialog>
  );
}
