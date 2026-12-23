"use client";

import { createContext, useContext, type ReactNode } from "react";
import { skeletonStyles } from "@/components/skeleton/skeleton";
import type { Access } from "@/lib/accounts/permissions";

/** Display only: picks the right words and shapes. The server decides what anyone may open. Null until the workspace has loaded. */
export const AccessContext = createContext<Access | null>(null);

/** Staff know some pages by another name, so until the role is certain the page keeps its shape with every word greyed out. */
export function ByAccess({ manager, staff }: { manager: ReactNode; staff: ReactNode }) {
  const access = useContext(AccessContext);
  return access === "STAFF" ? staff : access === "MANAGER" ? manager
    : <><p className="sr-only" role="status">Loading…</p><div className={skeletonStyles.pending} inert>{manager}</div></>;
}
