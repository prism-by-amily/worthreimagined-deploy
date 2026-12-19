import { ChevronRight } from "lucide-react";
import { deadlineDay, outlookStatuses, runOutLabel, type OutlookRow, type OutlookStatus } from "@/lib/stock/outlook-list";
import { amount, outlookAmount, shortDate } from "./consumption-format";
import { IngredientIllustration } from "./ingredient-illustration";
import type { Selected } from "./ingredient-drawer";
import styles from "./outlook.module.css";

const groupTitles: Record<OutlookStatus, string> = {
  out: "Out of stock", soon: "Run out within 7 days", expiring: "May expire before it’s used", review: "Need review", check: "Need a fresh count",
  learning: "Still learning usage", ok: "Enough for 7 days or more",
};
const groupHints: Partial<Record<OutlookStatus, string>> = {
  review: "The last count doesn’t add up with recorded stock.", check: "The last count is over 7 days old, too old to estimate from.",
  expiring: "There’s enough stock, but some won’t be used by its use-by date.",
  learning: "Predictions start after three usable counts covering at least a day.",
};

export function OutlookList({ items, grouped, categories, asOf, timeZone, onOpen }: {
  items: OutlookRow[]; grouped: boolean; categories: { id: string; name: string }[]; asOf: string; timeZone: string; onOpen: (item: Selected) => void;
}) {
  const names = new Map(categories.map(item => [item.id, item.name]));
  const groups = grouped ? outlookStatuses.map(status => ({ status, rows: items.filter(item => item.status === status) })).filter(group => group.rows.length) : [{ status: null, rows: items }];
  return <>
    <div className={styles.columns} aria-hidden="true"><span>Ingredient</span><span>In stock now</span><span>Estimated to run out</span><span>Expiry</span></div>
    {groups.map(group => <section key={group.status ?? "all"} aria-label={group.status ? groupTitles[group.status] : "Ingredients"}>
      {group.status && <div className={styles.groupHead}><h2>{groupTitles[group.status]}</h2>{groupHints[group.status] && <p>{groupHints[group.status]}</p>}</div>}
      <ul>{group.rows.map(row => <li key={`${row.productId}/${row.unit}`}>
        <button type="button" className={styles.row} onClick={() => onOpen({ productId: row.productId, unit: row.unit, name: row.name })}>
          <span className={styles.art}><IngredientIllustration name={row.name} /></span>
          <span className={styles.name}><strong>{row.name}</strong><small>{names.get(row.categoryId ?? "") ?? "Uncategorised"}</small></span>
          <span className={styles.left}><strong><span className="sr-only">In stock: </span>{row.estimated ? <><span aria-hidden="true">≈ </span><span className="sr-only">about </span>{outlookAmount(row.left, row.unit)}</> : amount(row.left, row.unit)}</strong><small>Counted {shortDate(row.checkedAt, timeZone)}</small></span>
          <span className={styles.runOut} data-status={row.status}><strong>{row.runsOutAt && <span className="sr-only">Estimated to run out: </span>}{runOutLabel(row, asOf, timeZone)}</strong>
            {row.dailyUse !== null && <small>{[Number(row.dailyUse) > 0 && `${outlookAmount(row.dailyUse, row.unit)} a day`, row.uncertain ? "less certain" : row.early && "early estimate"].filter(Boolean).join(" · ")}</small>}</span>
          <span className={styles.expiry} data-empty={!row.expired && !row.waste}>{!row.expired && !row.waste && <span aria-hidden="true">–</span>}
            {row.expired && <strong data-tone="past">{outlookAmount(row.expired, row.unit)} past use-by</strong>}
            {row.waste && <><strong>{outlookAmount(row.waste.quantity, row.unit)} may go to waste</strong><small>{row.waste.batches > 1 ? "First use-by" : "Use-by"} {deadlineDay(row.waste.at, timeZone)}</small></>}</span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </li>)}</ul>
    </section>)}
  </>;
}
