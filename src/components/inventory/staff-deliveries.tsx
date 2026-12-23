"use client";

import { PackagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";

export const ADD_STOCK_EVENT = "worth:add-stock";

/** Staff can't see stock levels, so this page only opens the delivery drawer the app shell owns. */
export function StaffDeliveries() {
  return (
    <section className="app-error-panel" aria-labelledby="staff-deliveries-title">
      <h2 id="staff-deliveries-title">Register a delivery</h2>
      <p>Add each product as it arrives: the amount, its use-by or best-before date, and where it is stored. You can also import a supplier’s CSV.</p>
      <Button type="button" onClick={() => window.dispatchEvent(new Event(ADD_STOCK_EVENT))}><PackagePlus size={17} aria-hidden="true" />Register a delivery</Button>
    </section>
  );
}
