import { RedistributionFrame } from "@/components/redistribution/redistribution-frame";
import { skeletonStyles as bones } from "@/components/skeleton/skeleton";
import { OutlookSkeleton } from "@/components/stock/stock-skeletons";
import { Button } from "@/components/ui/button";
import styles from "@/components/redistribution/redistribution.module.css";

export default function RedistributionLoading() {
  return <RedistributionFrame action={<Button disabled aria-hidden="true" tabIndex={-1} className={`${styles.create} ${bones.control}`}>Create offer</Button>}><OutlookSkeleton kind="redistribution" selects={1} label="Loading plans and offers…" /></RedistributionFrame>;
}
