import { ByAccess } from "@/components/app-shell/access-context";
import { StockFrame } from "@/components/stock/shared";
import { ReconciliationSkeleton } from "@/components/stock/stock-skeletons";

export default function StockReconciliationLoading() {
  return <ByAccess
    manager={<StockFrame active="/stock-reconciliation" title="Stock checks" description="Count what is physically there, then a manager approves the correction."><ReconciliationSkeleton /></StockFrame>}
    staff={<StockFrame staff active="/stock-reconciliation" title="Count stock" description="Count what is physically there. A manager checks and approves it."><ReconciliationSkeleton /></StockFrame>}
  />;
}
