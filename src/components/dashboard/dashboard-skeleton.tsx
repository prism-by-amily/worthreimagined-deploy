import { Bone, Lines, skeletonStyles as bones, times } from "@/components/skeleton/skeleton";
import styles from "./dashboard.module.css";

export function DashboardSkeleton() {
  return <div className={styles.page} data-skeleton="" aria-busy="true">
    <p className="sr-only" role="status">Loading your dashboard…</p>
    <div className={`${styles.horizon} ${bones.dark}`} data-loading="" aria-hidden="true"><div className={bones.stack}><Bone w="min(420px, 80%)" h={32} r={8} /><Bone w="min(300px, 60%)" h={14} /><Bone h={250} r={16} /></div></div>
    <div className={styles.below} aria-hidden="true">
      <ul className={styles.cards}>{times(3).map(card => <li key={card} data-loading=""><div className={bones.inline} style={{ padding: "1.1rem 1.2rem" }}><Bone w={40} h={40} r={12} /><Bone w="50%" h={14} /></div></li>)}</ul>
      <div className={styles.next} data-loading=""><div className={bones.stack} style={{ padding: "0 .65rem" }}><Bone w={140} h={18} />{times(3).map(row => <div key={row} className={bones.inline} style={{ flexWrap: "nowrap" }}><Bone w={40} h={40} r={12} /><Lines className={bones.grow} w="45%" small="65%" /></div>)}</div></div>
    </div>
  </div>;
}
