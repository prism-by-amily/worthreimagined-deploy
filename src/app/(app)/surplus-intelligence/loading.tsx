import { PrismLoader } from "@/components/prism-loader";
import { SurplusFrame } from "@/components/stock/surplus-frame";

export default function SurplusIntelligenceLoading() {
  return <SurplusFrame><PrismLoader large label="Looking for food to spare…" /></SurplusFrame>;
}
