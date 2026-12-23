import { ExpiryFrame } from "@/components/expiry/expiry-frame";
import { OutlookSkeleton } from "@/components/stock/stock-skeletons";

export default function ExpiryManagementLoading() {
  return <ExpiryFrame><OutlookSkeleton kind="expiry" selects={1} label="Checking your stock dates…" /></ExpiryFrame>;
}
