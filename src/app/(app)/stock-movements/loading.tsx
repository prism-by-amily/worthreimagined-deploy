import { ByAccess } from "@/components/app-shell/access-context";
import { StockFrame } from "@/components/stock/shared";
import { MovementsSkeleton } from "@/components/stock/stock-skeletons";

export default function StockMovementsLoading() {
  return <ByAccess
    manager={<StockFrame active="/stock-movements" title="Stock movements" description="An auditable record of deliveries, usage and every stock correction."><MovementsSkeleton /></StockFrame>}
    staff={<StockFrame staff active="/stock-movements" title="Waste" description="Record food that is used up, thrown away or past its date."><MovementsSkeleton staff /></StockFrame>}
  />;
}
