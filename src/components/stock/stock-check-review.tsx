import { Decimal } from "@/lib/inventory/quantities";
import { increaseReasons } from "@/lib/stock/count-entry";
import { expiryDay, type CountGroup, type countTotals } from "@/lib/stock/count-review";
import { amount, shortDate } from "./consumption-format";
import shared from "./stock.module.css";
import styles from "./stock-check.module.css";

export function signedAmount(value: string, unit: string) {
  const difference = new Decimal(value);
  return difference.isZero() ? "No change" : `${difference.gt(0) ? "+" : ""}${amount(value, unit)}`;
}
const tone = (value: string | null) => value === null || new Decimal(value).isZero() ? "same" : new Decimal(value).lt(0) ? "lower" : "higher";

export function CountTotals({ totals }: { totals: ReturnType<typeof countTotals> }) {
  const missing = totals.total - totals.counted;
  return <dl className={styles.totals}>
    <div><dt>Same as recorded</dt><dd>{totals.same}</dd></div>
    <div data-tone={totals.lower ? "lower" : undefined}><dt>Less than recorded</dt><dd>{totals.lower}</dd></div>
    <div data-tone={totals.higher ? "higher" : undefined}><dt>More than recorded</dt><dd>{totals.higher}</dd></div>
    {missing > 0 && <div><dt>Not counted</dt><dd>{missing}</dd></div>}
  </dl>;
}

/** Closed and submitted checks are for reading, so compare rather than show disabled inputs. */
export function CountReview({ groups, timeZone }: { groups: CountGroup[]; timeZone: string }) {
  return <>{groups.map(group => <section key={group.key} className={`${shared.panel} ${styles.review}`}>
    <table>
      <caption>{group.name}</caption>
      <thead><tr><th scope="col">Batch</th><th scope="col">Recorded</th><th scope="col">Counted</th><th scope="col">Difference</th></tr></thead>
      <tbody>{group.lines.map(({ item, counted, value, difference }) => <tr key={item.id}>
        <th scope="row">{item.container?.serial ?? item.batch.manufacturerBatchNumber ?? item.batch.internalCode}
          <small>{item.bucket === "QUARANTINED" && <b>Quarantined · </b>}{expiryDay(item.effectiveDeadlineAt, timeZone) ? `Expires ${shortDate(new Date(Date.parse(item.effectiveDeadlineAt!) - 1).toISOString(), timeZone)}` : "Expiry not recorded"}</small></th>
        <td>{amount(item.expectedQuantity, item.unit)}</td><td>{counted ? amount(value, item.unit) : "Not counted"}</td>
        <td data-tone={tone(difference)}>{difference === null ? "—" : signedAmount(difference, item.unit)}{tone(difference) === "higher" && <small>{item.increaseReason ? increaseReasons[item.increaseReason] : "No reason given"}</small>}</td>
      </tr>)}</tbody>
      {group.lines.length > 1 && <tfoot><tr><th scope="row">Total</th><td>{amount(group.recorded, group.unit)}</td><td>{amount(group.left, group.unit)}</td><td data-tone={tone(group.difference)}>{group.difference === null ? "—" : signedAmount(group.difference, group.unit)}</td></tr></tfoot>}
    </table>
  </section>)}</>;
}
