import { ArrowRight, ChevronRight } from "lucide-react";
import { nextCountList, type CountPlan, type PlannedCount } from "@/lib/stock/count-plan";
import { deadlineDay, runOutLabel } from "@/lib/stock/outlook-list";
import { shortDate } from "./consumption-format";
import shared from "./stock.module.css";
import styles from "./count-today.module.css";

const items = (count: number) => `${count} ${count === 1 ? "item" : "items"}`;

function reasonText({ reason, at, lastCheck }: PlannedCount, asOf: string, timeZone: string) {
  if (reason === "waste") return `May be left over on ${deadlineDay(at!, timeZone)}`;
  if (reason === "runout") {
    const when = runOutLabel({ status: "soon", runsOutAt: at }, asOf, timeZone);
    return when === "May have run out" ? when : `May run out ${when === "Today" || when === "Tomorrow" ? when.toLowerCase() : `on ${when}`}`;
  }
  if (reason === "review") return "Last count didn’t add up";
  if (reason === "new") return "Never counted";
  return `${reason === "undated" ? "No expiry date recorded · " : ""}Last counted ${shortDate(lastCheck!, timeZone)}`;
}

/** Today's whole list, one card per storage area so several people can count at once. */
export function CountToday({ plan, timeZone, canWrite, busy, onStart }: { plan: CountPlan; timeZone: string; canWrite: boolean; busy: boolean; onStart: (areaId: string | null) => void }) {
  const done = plan.countedToday, all = plan.due + plan.inProgress + done;
  if (!all && !plan.tomorrow) return null;
  return <section className={`${shared.panel} ${styles.today}`} aria-labelledby="count-today-title">
    <header>
      <div><h2 id="count-today-title">Count today</h2>
        <p>{plan.due ? `${items(plan.due)} left to count${plan.urgent ? `, ${plan.urgent} urgent` : ""}. Pick an area and start.` : plan.inProgress ? "Everything left is in an unfinished check." : "All done for today."}</p></div>
      {all > 0 && <div className={styles.progress}><span>{done} of {all} done</span><progress value={done} max={all} aria-label="Items counted today" /></div>}
    </header>
    {plan.areas.length > 0 && <ul className={styles.areas}>{plan.areas.map(area => {
      const next = nextCountList(area.items).length, rest = area.items.length - next;
      return <li key={area.id ?? "none"}>
        <div className={styles.area}>
          <div><h3>{area.name}</h3><p>{items(area.items.length)}{area.urgent > 0 && <strong> · {area.urgent} urgent</strong>}</p></div>
          {canWrite && <button type="button" className={shared.button} disabled={busy} aria-label={`Start counting ${area.name}`} onClick={() => onStart(area.id)}>{rest ? `Count first ${next}` : "Start counting"}<ArrowRight size={16} aria-hidden="true" /></button>}
        </div>
        <details open={plan.due <= 12 || undefined}>
          <summary><ChevronRight size={15} aria-hidden="true" />See what’s on the list</summary>
          <ol>{area.items.map(item => <li key={item.productId} data-reason={item.reason}>
            <strong>{item.name}</strong><span>{reasonText(item, plan.asOf, timeZone)}{item.alsoIn.length > 0 && ` · Also in ${item.alsoIn.join(", ")}`}</span></li>)}</ol>
        </details>
      </li>;
    })}</ul>}
    <p className={styles.foot}>{[plan.inProgress > 0 && `${items(plan.inProgress)} already in unfinished checks`, `Tomorrow: ${items(plan.tomorrow)}${plan.due ? ", plus anything missed today" : ""}`].filter(Boolean).join(" · ")}</p>
  </section>;
}
