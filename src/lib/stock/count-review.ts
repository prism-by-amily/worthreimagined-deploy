import { Decimal } from "@/lib/inventory/quantities";
import { validPhysicalCount } from "./count-entry";
import type { CountItem } from "./views";

export type CountLine = { item: CountItem; value: string; counted: boolean; difference: string | null };
/** In a blind count `recorded` and every `difference` are null. */
export type CountGroup = {
  key: string; name: string; unit: string; lines: CountLine[]; counted: number;
  recorded: string | null; left: string | null; difference: string | null;
};

export function countLine(item: CountItem, value = ""): CountLine {
  const counted = validPhysicalCount(value, item);
  return { item, value, counted, difference: counted && item.expectedQuantity !== null ? new Decimal(value).minus(item.expectedQuantity).toFixed() : null };
}

// Deadlines are exclusive cutoffs: a printed date ends at the next local
// midnight. Step back an instant so people see the date on the package.
export function expiryDay(deadline: string | null, timeZone: string) {
  if (!deadline) return null;
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.parse(deadline) - 1));
}

function compareItems(a: CountItem, b: CountItem) {
  if (a.bucket !== b.bucket) return a.bucket === "AVAILABLE" ? -1 : 1;
  const first = a.effectiveDeadlineAt ? Date.parse(a.effectiveDeadlineAt) : Infinity;
  const second = b.effectiveDeadlineAt ? Date.parse(b.effectiveDeadlineAt) : Infinity;
  if (first !== second) return first < second ? -1 : 1;
  return a.batch.internalCode.localeCompare(b.batch.internalCode) ||
    (a.container?.serial ?? "").localeCompare(b.container?.serial ?? "", "en-GB", { numeric: true }) || a.id.localeCompare(b.id);
}

/** Group rows as people count them. A total appears only once every row is counted. */
export function groupCounts(items: CountItem[], counts: Record<string, string>): CountGroup[] {
  const groups = new Map<string, CountItem[]>();
  for (const item of items) {
    const key = `${item.batch.productId}/${item.unit}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups].map(([key, members]) => {
    const lines = members.sort(compareItems).map(item => countLine(item, counts[item.id]));
    const counted = lines.filter(line => line.counted).length;
    const blind = lines.some(line => line.item.expectedQuantity === null);
    const recorded = blind ? null : lines.reduce((sum, line) => sum.plus(line.item.expectedQuantity!), new Decimal(0));
    const left = counted === lines.length ? lines.reduce((sum, line) => sum.plus(line.value), new Decimal(0)) : null;
    return { key, name: members[0].batch.product.name, unit: members[0].unit, lines, counted, recorded: recorded?.toFixed() ?? null, left: left?.toFixed() ?? null, difference: left && recorded ? left.minus(recorded).toFixed() : null };
  }).sort((a, b) => a.name.localeCompare(b.name, "en-GB", { sensitivity: "base", numeric: true }) || a.key.localeCompare(b.key));
}

/** Blind counts only total what is counted; same/lower/higher stay zero. */
export function countTotals(items: CountItem[], counts: Record<string, string>) {
  const totals = { total: items.length, counted: 0, same: 0, lower: 0, higher: 0, blind: items.some(item => item.expectedQuantity === null) };
  for (const item of items) {
    const { counted, difference } = countLine(item, counts[item.id]);
    if (!counted) continue;
    totals.counted++;
    if (difference === null) continue;
    const sign = new Decimal(difference);
    totals[sign.isZero() ? "same" : sign.lt(0) ? "lower" : "higher"]++;
  }
  return totals;
}
