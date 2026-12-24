"use client";

import { useCallback, useEffect, useState } from "react";
import { inventoryRequest, messageFor } from "@/components/inventory/client-api";
import type { ExpectedDelivery } from "@/lib/suppliers/expected";

export type SupplierOption = { id: string; name: string; accountReference: string | null };
/** Two suppliers can share a name, so the account number is shown when there is one. */
export const supplierLabel = ({ name, accountReference }: SupplierOption) => accountReference ? `${name} · ${accountReference}` : name;

function useList<T>(path: string, locationId: string) {
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState("");
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    inventoryRequest<{ items: T[] }>(path, { signal: controller.signal })
      .then((data) => { setItems(data.items); setError(""); }).catch((cause) => { if (!controller.signal.aborted) setError(messageFor(cause)); });
    return () => controller.abort();
  }, [path, locationId, turn]);
  const reload = useCallback(() => setTurn((value) => value + 1), []);
  return { items, setItems, error, reload };
}

/** The suppliers in use, by name. `items` is null until they load. */
export function useSupplierOptions(locationId: string) {
  const { items, setItems, error, reload } = useList<SupplierOption>("/api/suppliers?list=all", locationId);
  const add = (supplier: SupplierOption) => setItems((current) => [...(current ?? []).filter(({ id }) => id !== supplier.id), supplier].sort((a, b) => a.name.localeCompare(b.name)));
  return { items, error, reload, add };
}
/** Deliveries this restaurant is still waiting for. */
export const useExpectedDeliveries = (locationId: string) => useList<ExpectedDelivery>("/api/expected-deliveries", locationId);
