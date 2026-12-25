import { ByAccess } from "@/components/app-shell/access-context";
import { DeliveriesSkeleton, InventorySkeleton } from "@/components/skeleton/pages";

export default function InventoryLoading() {
  return <ByAccess
    manager={<><div className="app-page-heading"><h1>Inventory</h1><p>Your registered stock, with product details and a history of each delivery.</p></div><InventorySkeleton /></>}
    staff={<><div className="app-page-heading"><h1>Deliveries</h1><p>Register what arrives, so each delivery gets its own use-by date and labels.</p></div><DeliveriesSkeleton /></>}
  />;
}
