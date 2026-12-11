"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ExpiryRefresh({ asOf, refreshAt }: { asOf: string; refreshAt: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const refresh = () => startTransition(() => router.refresh());
    const revisit = () => {
      if (document.visibilityState === "visible" && Date.now() - Date.parse(asOf) > 60_000) refresh();
    };
    const timer = window.setTimeout(() => {
      if (document.visibilityState === "visible") refresh();
    }, Math.max(1000, Date.parse(refreshAt) - Date.now() + 250));
    window.addEventListener("focus", revisit);
    document.addEventListener("visibilitychange", revisit);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", revisit);
      document.removeEventListener("visibilitychange", revisit);
    };
  }, [asOf, refreshAt, router]);

  return <Button type="button" variant="outline" disabled={pending} aria-busy={pending} onClick={() => startTransition(() => router.refresh())}><RefreshCw size={15} aria-hidden="true" />{pending ? "Refreshing…" : "Refresh"}</Button>;
}
