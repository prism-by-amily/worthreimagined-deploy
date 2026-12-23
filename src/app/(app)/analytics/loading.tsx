import { StockFrame } from "@/components/stock/shared";
import { OutlookSkeleton } from "@/components/stock/stock-skeletons";

export default function AnalyticsLoading() {
  return <StockFrame active="/analytics" title="Stock outlook" description="See what may run out or expire first. Amounts and dates are estimates from your stock checks and batch dates."><OutlookSkeleton kind="outlook" label="Loading your stock outlook…" /></StockFrame>;
}
