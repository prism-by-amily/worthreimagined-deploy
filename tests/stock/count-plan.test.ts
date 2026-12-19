import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Decimal } from "@/lib/inventory/quantities";
import { buildCountPlan, nextCountList, type CountCandidate, type PlannedCount } from "@/lib/stock/count-plan";
import type { Lot } from "@/lib/stock/fefo";
import type { StockOutlook } from "@/lib/stock/outlook";

const DAY = 86_400_000, zone = "Europe/London", start = Date.parse("2026-12-19T12:00:00Z"), fridge = { id: "fridge", name: "Walk-in fridge" };
const lot = (life: number | null, kind: Lot["kind"] = "use_by", arrived = start): Lot => ({ code: "B", quantity: new Decimal(1000), kind, arrivedAt: arrived, deadline: life === null ? null : arrived + life * DAY });
const item = (productId: string, extra: Partial<CountCandidate> = {}): CountCandidate => ({ productId, name: `Item ${productId}`, lots: [lot(null, "none")], outlook: null, lastCheck: null, everyHours: null, areas: [fridge], batches: 1, rows: 2, ...extra });
const plan = (items: CountCandidate[], at = start, open: string[] = []) => buildCountPlan(items, new Set(open), new Date(at), zone);
const due = (items: CountCandidate[], at = start, open: string[] = []) => plan(items, at, open).areas.flatMap(area => area.items);
const outlook = (extra: object) => ({ state: "ready", shortHistory: false, losses: [], runsOutAt: null, ...extra }) as unknown as StockOutlook;
const ids = (count: number, prefix: string) => Array.from({ length: count }, (_, i) => `${prefix}-${(i * 7919).toString(16)}`);

describe("count rota for a 500-item kitchen", () => {
  const kitchen = () => [...ids(120, "short").map(id => item(id)), ...ids(380, "long").map(id => item(id))];
  /** Counts everything that is due each day, and records when each item was counted. */
  function run(items: CountCandidate[], days: number) {
    const loads: number[] = [], times = new Map<string, number[]>();
    for (let day = 0; day < days; day++) {
      const at = start + day * DAY;
      for (const row of items) if (row.productId.startsWith("short")) row.lots = [lot(5, "use_by", at)];
      const today = due(items, at);
      loads.push(today.length);
      for (const { productId } of today) { items.find(row => row.productId === productId)!.lastCheck = new Date(at); times.set(productId, [...times.get(productId) ?? [], day]); }
    }
    return { loads, times };
  }
  it("never caps the list, reaches every item, and spreads the work evenly", () => {
    const { loads, times } = run(kitchen(), 36);
    assert.equal(times.size, 500);
    assert(loads[0] >= 120 && loads[0] < 250, `first day ${loads[0]}`);
    // 120 every 2 days and 380 every 6 days is about 123 a day.
    for (const load of loads.slice(12)) assert(load > 85 && load < 165, `${loads}`);
    for (const [id, days] of times) for (let i = 1; i < days.length; i++) assert(days[i] - days[i - 1] <= (id.startsWith("short") ? 2 : 6), `${id}: ${days}`);
  });
  it("spreads out again after a full stock take, without asking for long-life food straight away", () => {
    const items = kitchen(); for (const row of items) row.lastCheck = new Date(start - DAY);
    const { loads, times } = run(items, 24);
    assert(loads[0] < 100); assert(Math.max(...loads) < 300, `${loads}`);
    for (const load of loads.slice(12)) assert(load > 85 && load < 165, `${loads}`);
    for (const [id, days] of times) if (id.startsWith("long")) assert(days[0] >= 2, `${id} counted again on day ${days[0]}`);
  });
  it("keeps a missed item on the list until it is counted", () => {
    const missed = item("rice", { lastCheck: new Date(start - 20 * DAY) });
    for (let day = 0; day < 8; day++) assert.equal(due([missed], start + day * DAY).length, 1);
  });
});

describe("how often and why", () => {
  const counted = (daysAgo: number) => new Date(start - daysAgo * DAY);
  it("uses the dates on batches, not the kind of food", () => {
    const asked = (lots: Lot[]) => due([item("x", { lots, lastCheck: counted(2) })]).length;
    assert.equal(asked([lot(4)]), 1); assert.equal(asked([lot(30)]), 1);
    assert.equal(asked([lot(300)]), 0); assert.equal(asked([lot(5, "best_before")]), 0);
    // Frozen food that is now close to its use-by joins the short-life rota.
    assert.equal(asked([lot(300, "use_by", start - 291 * DAY)]), 1);
    const [undated] = due([item("x", { lots: [lot(null, "unknown")], lastCheck: counted(2) })]); assert.equal(undated.reason, "undated");
  });
  it("asks sooner when food may be wasted or run out, and puts it first", () => {
    const rows = due([
      item("new", { lots: [lot(5)] }),
      item("low", { lastCheck: counted(2), outlook: outlook({ runsOutAt: new Date(start + DAY).toISOString() }) }),
      item("waste", { lastCheck: counted(2), outlook: outlook({ losses: [{ code: "B", quantity: "1", likely: true, at: new Date(start + 5 * DAY).toISOString() }] }) }),
      item("odd", { lastCheck: counted(2), outlook: { state: "unavailable", reason: "needs_review" } as StockOutlook }),
      item("far", { lastCheck: counted(2), outlook: outlook({ losses: [{ code: "B", quantity: "1", likely: true, at: new Date(start + 20 * DAY).toISOString() }] }) }),
    ]);
    assert.deepEqual(rows.map(row => [row.productId, row.reason]), [["waste", "waste"], ["low", "runout"], ["odd", "review"], ["new", "new"]]);
  });
  it("always follows a manager's own timing", () => {
    const set = (everyHours: number, hoursAgo: number) => due([item("x", { lots: [lot(3)], everyHours, lastCheck: new Date(start - hoursAgo * 3_600_000) })]).length;
    assert.equal(set(168, 5 * 24), 0); assert.equal(set(168, 7 * 24), 1);
    assert.equal(set(24, 20), 1, "due from the morning, not the exact hour"); assert.equal(set(24, 2), 0);
    assert.equal(set(8, 7), 0); assert.equal(set(8, 8), 1);
    assert.equal(due([item("x", { everyHours: 8760 })]).length, 1, "never counted");
  });
  it("uses the restaurant's own days", () => {
    const late = item("x", { everyHours: 24, lastCheck: new Date("2026-07-01T22:30:00Z") });
    // 23:30 in London on 1 July, so it is due from London midnight, not UTC midnight.
    assert.equal(due([late], Date.parse("2026-07-02T22:30:00Z")).length, 1);
    assert.equal(due([late], Date.parse("2026-07-01T22:59:00Z")).length, 0);
    assert.equal(due([late], Date.parse("2026-07-01T23:01:00Z")).length, 1);
  });
});

describe("sharing the work", () => {
  it("groups by main storage area and leaves out food someone is already counting", () => {
    const freezer = { id: "freezer", name: "Freezer" }, fresh = { lots: [lot(4)] };
    const result = plan([item("a", { ...fresh, areas: [freezer, fridge] }), item("b", fresh), item("c", fresh), item("d", { ...fresh, areas: [] }), item("e", { ...fresh, lastCheck: new Date(start - 3_600_000) })], start, ["c"]);
    assert.deepEqual(result.areas.map(area => [area.name, area.items.map(row => row.productId)]), [["Freezer", ["a"]], ["Walk-in fridge", ["b"]], ["No storage area", ["d"]]]);
    assert.deepEqual(result.areas[0].items[0].alsoIn, ["Walk-in fridge"]);
    assert.deepEqual([result.due, result.inProgress, result.countedToday], [3, 1, 1]);
  });
  it("splits a long list into checks the server accepts", () => {
    const rows = (count: number, batches: number, size: number) => Array.from({ length: count }, (_, i) => ({ productId: String(i), batches, rows: size })) as PlannedCount[];
    assert.equal(nextCountList(rows(120, 1, 2)).length, 50); assert.equal(nextCountList(rows(3, 1, 2)).length, 3);
    assert.equal(nextCountList(rows(50, 20, 40)).length, 25); assert.equal(nextCountList(rows(50, 1, 100)).length, 10);
    assert.equal(nextCountList(rows(2, 900, 900)).length, 1); assert.equal(nextCountList([]).length, 0);
  });
});
