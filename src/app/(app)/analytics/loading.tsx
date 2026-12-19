import { PrismLoader } from "@/components/prism-loader";
import { StockFrame } from "@/components/stock/shared";

export default function AnalyticsLoading() {
  return <StockFrame active="/analytics" title="Stock outlook" description="See what may run out or expire first. Amounts and dates are estimates from your stock checks and batch dates."><PrismLoader large label="Loading your stock outlook…" /></StockFrame>;
}
