import { PrismLoader } from "@/components/prism-loader";
import { RedistributionFrame } from "@/components/redistribution/redistribution-frame";

export default function RedistributionLoading() {
  return <RedistributionFrame><PrismLoader large label="Loading plans and offers…" /></RedistributionFrame>;
}
