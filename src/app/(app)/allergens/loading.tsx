import { AllergensFrame } from "@/components/allergens/allergens-frame";
import { OutlookSkeleton } from "@/components/stock/stock-skeletons";

export default function AllergensLoading() {
  return <AllergensFrame><OutlookSkeleton kind="allergens" selects={0} label="Loading products and their allergens…" /></AllergensFrame>;
}
