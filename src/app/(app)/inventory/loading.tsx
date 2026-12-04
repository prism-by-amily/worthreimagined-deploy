import { WhiskLoader } from "@/components/whisk-loader";

export default function InventoryLoading() {
  return <><div className="app-page-heading"><h1>Inventory</h1><p>Your registered stock, with product details and a history of each delivery.</p></div><WhiskLoader large label="Loading your stock…" /></>;
}
