import { ExpiryFrame } from "@/components/expiry/expiry-frame";
import { PrismLoader } from "@/components/prism-loader";

export default function ExpiryManagementLoading() {
  return <ExpiryFrame><PrismLoader large label="Checking your stock dates…" /></ExpiryFrame>;
}
