import { StockFrame } from "@/components/stock/shared";
import { OutlookSkeleton } from "@/components/stock/stock-skeletons";

export default function SampleKitchenLoading() {
  return <StockFrame active="/analytics" title="Sample kitchen" description="Stock outlook with invented ingredients, to show what may be safe to give away."><OutlookSkeleton kind="outlook" label="Loading the sample kitchen…" /></StockFrame>;
}
