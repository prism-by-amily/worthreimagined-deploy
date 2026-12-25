export const STOCK_UPDATED_EVENT = "worth-stock-updated";
/** Any saved change in this tab, such as submitted counts or a finished plan, even when stock stays the same. */
export const REQUEST_SAVED_EVENT = "worth-request-saved";

function announceStockUpdate() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(STOCK_UPDATED_EVENT));
  // Only an invalidation timestamp crosses tabs; no stock or account data is stored.
  try { window.localStorage.setItem(STOCK_UPDATED_EVENT, String(Date.now())); } catch { /* Refresh on focus still works when storage is unavailable. */ }
}

export async function inventoryRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, { ...options, headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...options.headers } });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new InventoryRequestError(response.status, data?.error || "Unable to complete this request.", data?.fields ?? {});
  const method = (options.method ?? "GET").toUpperCase();
  if (method === "GET" || method === "HEAD") return data as T;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(REQUEST_SAVED_EVENT));
  if (
    /^\/api\/stock\/reconciliations\/[^/]+$/.test(path) && data?.status === "APPROVED" ||
    // Other open tabs may still show food as safe to offer, or as unchecked.
    /^\/api\/products\/[^/]+\/allergens$/.test(path) || /^\/api\/suppliers\/[^/]+\/changes$/.test(path) ||
    path === "/api/stock/movements" || path === "/api/stock-registrations" || path === "/api/stock-imports" && data?.result
  ) announceStockUpdate();
  return data as T;
}
export class InventoryRequestError extends Error {
  constructor(public status: number, message: string, public fields: Record<string, string> = {}) { super(message); }
}
export const messageFor = (error: unknown) => error instanceof Error ? error.message : "Check your connection and try again.";
