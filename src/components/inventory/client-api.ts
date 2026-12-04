export async function inventoryRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, { ...options, headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...options.headers } });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new InventoryRequestError(response.status, data?.error || "Unable to complete this request.", data?.fields ?? {});
  return data as T;
}
export class InventoryRequestError extends Error {
  constructor(public status: number, message: string, public fields: Record<string, string> = {}) { super(message); }
}
export const messageFor = (error: unknown) => error instanceof Error ? error.message : "Check your connection and try again.";
