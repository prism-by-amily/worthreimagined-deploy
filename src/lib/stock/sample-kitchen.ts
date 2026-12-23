import { Temporal } from "@js-temporal/polyfill";
import { Decimal } from "@/lib/inventory/quantities";
import { stockOutlook, type StockNow } from "./outlook";
import { outlookRow } from "./outlook-list";
import { surplusAdvice } from "./surplus";
import { BUSY_FACTORS, forecastable, surplusItem, type SurplusView } from "./surplus-list";

// Invented numbers for demonstrations. They run through the real forecast and are never
// saved, so removing the sample means deleting this file, the two /sample pages and their links.
const DAY = 86_400_000;
// A repeating, slightly uneven fortnight: share of an average day's use.
const pattern = [0.92, 1.05, 0.88, 1.12, 1.08, 0.97, 1.02, 0.9, 1.1, 0.95, 1.04, 1.13, 0.86, 0.98];
type Recipe = {
  name: string; category: string; unit: string; perDay: number; days: number; growth: number;
  /** Days since the last count, when it wasn't today. */
  countedAgo?: number;
  /** Purchase cost per 1000 g, 1000 ml or piece. Missing means unknown, as in a real kitchen. */
  cost?: string;
  batches: { code: string; quantity: number; useByDays?: number; bestBeforeDays?: number }[];
};
const recipes: Recipe[] = [
  { name: "Chicken thighs", category: "Meat", unit: "G", perDay: 3000, days: 56, growth: 0, cost: "6.20", batches: [{ code: "SAMPLE-CHICKEN-1", quantity: 20000, useByDays: 3 }] },
  { name: "Greek yoghurt", category: "Dairy & eggs", unit: "G", perDay: 1500, days: 56, growth: 0, cost: "3.40", batches: [{ code: "SAMPLE-YOGHURT-1", quantity: 7000, useByDays: 2 }, { code: "SAMPLE-YOGHURT-2", quantity: 9000, useByDays: 5 }] },
  { name: "Whole milk", category: "Dairy & eggs", unit: "ML", perDay: 2000, days: 35, growth: 0.03, cost: "1.05", batches: [{ code: "SAMPLE-MILK-1", quantity: 30000, useByDays: 4 }] },
  { name: "Cherry tomatoes", category: "Vegetables", unit: "G", perDay: 1200, days: 9, growth: 0, batches: [{ code: "SAMPLE-TOMATO-1", quantity: 9000, useByDays: 3 }] },
  { name: "Free-range eggs", category: "Dairy & eggs", unit: "EACH", perDay: 40, days: 42, growth: 0, batches: [{ code: "SAMPLE-EGGS-1", quantity: 130, bestBeforeDays: 12 }] },
  { name: "Basmati rice", category: "Dry goods", unit: "G", perDay: 1200, days: 42, growth: 0, batches: [{ code: "SAMPLE-RICE-1", quantity: 24000 }] },
  { name: "Baby spinach", category: "Vegetables", unit: "G", perDay: 600, days: 40, growth: 0, countedAgo: 3, cost: "7.50", batches: [{ code: "SAMPLE-SPINACH-1", quantity: 6000, useByDays: 3 }] },
  { name: "Sourdough loaves", category: "Bakery", unit: "EACH", perDay: 14, days: 49, growth: 0, batches: [{ code: "SAMPLE-BREAD-1", quantity: 60, useByDays: 2 }] },
];

export function sampleKitchen(asOf: Date, timeZone: string) {
  const at = asOf.getTime();
  const today = Temporal.Instant.from(asOf.toISOString()).toZonedDateTimeISO(timeZone).toPlainDate();
  return recipes.map(({ name, category, unit, perDay, days, growth, countedAgo = 0, cost = null, batches }, index) => {
    const counted = at - 3_600_000 - countedAgo * DAY;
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
    return { productId, unit, name, items, outlook, row, cost, surplus: surplusAdvice(items, now, asOf, outlook, BUSY_FACTORS) };
  });
}

/** The same ingredients as the Surplus Intelligence page receives them. */
export function sampleSurplus(asOf: Date, timeZone: string): SurplusView {
  const kitchen = sampleKitchen(asOf, timeZone);
  return {
    asOf: asOf.toISOString(), currency: "GBP", waiting: 0, checked: kitchen.filter(item => forecastable(item.outlook)).length,
    items: kitchen.flatMap(({ productId, unit, name, items, outlook, row, cost, surplus }) => surplusItem({ productId, unit, name, categoryId: row.categoryId, checkedAt: items[0].endAt }, outlook, surplus,
      () => ({ id: null, plan: null, eligible: null, allergens: null, unitCost: cost === null ? null : new Decimal(cost).div(unit === "EACH" ? 1 : 1000).toFixed() })) ?? []),
  };
}
