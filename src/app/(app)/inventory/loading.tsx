import { PrismLoader } from "@/components/prism-loader";

export default function InventoryLoading() {
  return <><div className="app-page-heading"><h1>Inventory</h1><p>Your registered stock, with product details and a history of each delivery.</p></div><PrismLoader large label="Loading your stock…" /></>;
}
