import { SurplusSkeleton } from "@/components/stock/stock-skeletons";
import { SurplusFrame } from "@/components/stock/surplus-frame";

export default function SurplusIntelligenceLoading() {
  return <SurplusFrame><SurplusSkeleton /></SurplusFrame>;
}
