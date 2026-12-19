import { PrismLoader } from "@/components/prism-loader";
import { StockFrame } from "@/components/stock/shared";

export default function StockReconciliationLoading() {
  return <StockFrame active="/stock-reconciliation" title="Stock checks" description="Count what is physically there, then a manager approves the correction."><PrismLoader large label="Loading your stock checks…" /></StockFrame>;
}
