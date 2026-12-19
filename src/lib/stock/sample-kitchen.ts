import { Temporal } from "@js-temporal/polyfill";
import { Decimal } from "@/lib/inventory/quantities";
import { stockOutlook, type StockNow } from "./outlook";
import { outlookRow } from "./outlook-list";
import { surplusAdvice } from "./surplus";

// Invented numbers for demonstrations. They run through the real forecast and are never
// saved, so removing the sample means deleting this file, /analytics/sample and its link.
const DAY = 86_400_000;
// A repeating, slightly uneven fortnight: share of an average day's use.
const pattern = [0.92, 1.05, 0.88, 1.12, 1.08, 0.97, 1.02, 0.9, 1.1, 0.95, 1.04, 1.13, 0.86, 0.98];
type Recipe = {
  name: string; category: string; unit: string; perDay: number; days: number; growth: number;
  batches: { code: string; quantity: number; useByDays?: number; bestBeforeDays?: number }[];
};
const recipes: Recipe[] = [
  { name: "Chicken thighs", category: "Meat", unit: "G", perDay: 3000, days: 56, growth: 0, batches: [{ code: "SAMPLE-CHICKEN-1", quantity: 20000, useByDays: 3 }] },
  { name: "Greek yoghurt", category: "Dairy & eggs", unit: "G", perDay: 1500, days: 56, growth: 0, batches: [{ code: "SAMPLE-YOGHURT-1", quantity: 7000, useByDays: 2 }, { code: "SAMPLE-YOGHURT-2", quantity: 9000, useByDays: 5 }] },
  { name: "Whole milk", category: "Dairy & eggs", unit: "ML", perDay: 2000, days: 35, growth: 0.03, batches: [{ code: "SAMPLE-MILK-1", quantity: 30000, useByDays: 4 }] },
  { name: "Cherry tomatoes", category: "Vegetables", unit: "G", perDay: 1200, days: 9, growth: 0, batches: [{ code: "SAMPLE-TOMATO-1", quantity: 9000, useByDays: 3 }] },
  { name: "Free-range eggs", category: "Dairy & eggs", unit: "EACH", perDay: 40, days: 42, growth: 0, batches: [{ code: "SAMPLE-EGGS-1", quantity: 130, bestBeforeDays: 12 }] },
  { name: "Basmati rice", category: "Dry goods", unit: "G", perDay: 1200, days: 42, growth: 0, batches: [{ code: "SAMPLE-RICE-1", quantity: 24000 }] },
];

export function sampleKitchen(asOf: Date, timeZone: string) {
  const at = asOf.getTime(), counted = at - 3_600_000;
  const today = Temporal.Instant.from(asOf.toISOString()).toZonedDateTimeISO(timeZone).toPlainDate();
  return recipes.map(({ name, category, unit, perDay, days, growth, batches }, index) => {
    const productId = `sample-${index}`, step = unit === "EACH" ? 1 : 10, stock = batches.reduce((sum, batch) => sum + batch.quantity, 0);
    let closing = stock;
    const items = Array.from({ length: days }, (_, ago) => {
      const used = Math.round(perDay * pattern[(days - ago) % pattern.length] * (1 + growth) ** -ago / step) * step;
      const end = counted - ago * DAY, left = String(closing);
      closing += used;
      return {
        id: `${productId}-${ago}`, productId, product: { name }, reconciliationId: `sample-check-${ago}`, startAt: new Date(end - DAY), endAt: new Date(end),
        openingQuantity: String(closing), closingQuantity: left, incomingQuantity: "0", nonConsumptionQuantity: "0", wastageQuantity: "0", directlyRecordedQuantity: "0",
        estimatedConsumptionQuantity: String(used), totalConsumptionQuantity: String(used), unit, durationSeconds: 86_400, averageDailyConsumption: String(used),
        dataQuality: "ESTIMATED", qualityFlags: [] as string[], stockout: false,
      };
    });
    const now: StockNow = { held: new Decimal(0), recordedUse: new Decimal(0), lots: batches.map(({ code, quantity, useByDays, bestBeforeDays }) => {
      const last = useByDays ?? bestBeforeDays;
      return {
        code, quantity: new Decimal(quantity), arrivedAt: counted - DAY, kind: useByDays !== undefined ? "use_by" : last !== undefined ? "best_before" : "none",
        deadline: last === undefined ? null : Number(today.add({ days: last + 1 }).toZonedDateTime(timeZone).epochMilliseconds),
      };
    }) };
    const outlook = stockOutlook(items, now, asOf, timeZone);
    const row = outlookRow({ productId, unit, name, categoryId: category, checkedAt: items[0].endAt }, outlook, asOf);
    return { productId, unit, name, items, outlook, row, surplus: surplusAdvice(items, now, asOf, outlook) };
  });
}
