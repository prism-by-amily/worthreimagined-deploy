import { SuppliersFrame } from "@/components/suppliers/suppliers-frame";
import { SuppliersSkeleton } from "@/components/stock/stock-skeletons";

export default function SuppliersLoading() {
  return <SuppliersFrame><SuppliersSkeleton /></SuppliersFrame>;
}
