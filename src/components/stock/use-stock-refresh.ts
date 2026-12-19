import { useEffect } from "react";
import { STOCK_UPDATED_EVENT } from "@/components/inventory/client-api";

/** Run `refresh` when stock changes here or in another tab, and when this tab is looked at again. Pass a stable function. */
export function useStockRefresh(refresh: () => void) {
  useEffect(() => {
    const update = () => { if (document.visibilityState === "visible") refresh(); };
    const changed = (event: StorageEvent) => { if (event.key === STOCK_UPDATED_EVENT) update(); };
    window.addEventListener(STOCK_UPDATED_EVENT, update);
    window.addEventListener("storage", changed);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.removeEventListener(STOCK_UPDATED_EVENT, update);
      window.removeEventListener("storage", changed);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [refresh]);
}
