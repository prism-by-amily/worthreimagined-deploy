import { PrismLoader } from "@/components/prism-loader";
import { StockFrame } from "@/components/stock/shared";

export default function StockMovementsLoading() {
  return <StockFrame active="/stock-movements" title="Stock movements" description="An auditable record of deliveries, usage and every stock correction."><PrismLoader large label="Loading your stock movements…" /></StockFrame>;
}
