"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function RefreshInventory() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return <Button type="button" variant="outline" disabled={pending} aria-busy={pending} onClick={() => startTransition(() => router.refresh())}><RefreshCw size={16} aria-hidden="true" />{pending ? "Refreshing…" : "Refresh"}</Button>;
}
