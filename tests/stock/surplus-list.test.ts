import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sampleKitchen, sampleSurplus } from "@/lib/stock/sample-kitchen";
import { atLevel, busyLevels, holdsUntil, notices, selectSurplus, spare, spareValue, split, trackRecord, useUp, type BusyLevel, type SurplusBatch, type SurplusItem } from "@/lib/stock/surplus-list";

const asOf = new Date("2026-12-19T12:00:00Z"), zone = "Europe/London";
const levels = busyLevels.map((_, level) => level as BusyLevel);
const view = sampleSurplus(asOf, zone), find = (name: string) => view.items.find(item => item.name === name)!;
const everything = { q: "", categoryId: "", group: "" as const, level: 0 as BusyLevel };
const batch = (changes: Partial<SurplusBatch> = {}): SurplusBatch => ({
  id: "b", code: "B", at: "2026-12-22T00:00:00.000Z", leftover: "5000", unitCost: null, eligible: null, plan: null, allergens: null,
  safe: { stock: "12000", unproven: null, passed: 19, tested: 20, record: "01111111111111111111", levels: [["5000", "3000"], ["4400", "2000"], ["3500", "500"], ["2000", "0"]].map(([leftover, quantity]) => ({ leftover, quantity })) }, ...changes,
});
const item = (name: string, batches = [batch()], changes: Partial<SurplusItem> = {}): SurplusItem =>
  ({ productId: name, unit: "G", name, categoryId: null, checkedAt: asOf.toISOString(), dailyUse: "2800", state: "ready", days: 40, batches, ...changes });

describe("how busy will you be", () => {
  it("never offers more when the kitchen is busier, and matches the outlook as usual", () => {
    for (const row of sampleKitchen(asOf, zone)) {
      if (row.surplus?.state !== "ready") continue;
      for (const safe of row.surplus.batches) {
        const steps = [safe, ...safe.busier!];
        assert.equal(steps.length, busyLevels.length);
        for (let i = 1; i < steps.length; i++) for (const key of ["quantity", "leftover"] as const) assert(Number(steps[i][key]) <= Number(steps[i - 1][key]), `${safe.code} ${key} grew`);
        for (const step of steps) assert(Number(step.quantity) >= 0 && Number(step.quantity) <= Number(step.leftover));
        assert(Number(steps[3].leftover) < Number(steps[0].leftover));
      }
    }
  });
  it("moves an ingredient to the right group as trade rises", () => {
    const bread = find("Sourdough loaves");
    assert.deepEqual(levels.map(level => atLevel(bread, level).group), ["give", "give", "watch", "watch"]);
    assert.equal(holdsUntil(bread), 1); assert.equal(holdsUntil(find("Chicken thighs")), 3); assert.equal(holdsUntil(find("Whole milk")), null);
    const gone = item("Cream", [batch({ safe: { ...batch().safe!, levels: [["900", "400"], ["500", "0"], ["0", "0"], ["0", "0"]].map(([leftover, quantity]) => ({ leftover, quantity })) } })]);
    assert.deepEqual(levels.map(level => atLevel(gone, level).group), ["give", "watch", "used", "used"]);
  });
});

describe("the list", () => {
  it("covers every state, soonest use-by first within a group, and leaves out food that isn't at risk", () => {
    const { rows, counts } = selectSurplus(view.items, everything);
    assert.deepEqual(rows.map(row => [row.item.name, row.now.group]), [["Greek yoghurt", "give"], ["Sourdough loaves", "give"], ["Chicken thighs", "give"], ["Whole milk", "watch"], ["Baby spinach", "count"], ["Cherry tomatoes", "learning"]]);
    assert.deepEqual(counts, { give: 3, watch: 1, count: 1, learning: 1, used: 0 }); assert.equal(view.checked, 8);
  });
  it("filters by text, category and group while the tiles keep their own counts", () => {
    assert.deepEqual(selectSurplus(view.items, { ...everything, q: " MILK " }).rows.map(row => row.item.name), ["Whole milk"]);
    assert.equal(selectSurplus(view.items, { ...everything, categoryId: "Dairy & eggs" }).rows.length, 2);
    const only = selectSurplus(view.items, { ...everything, group: "give" });
    assert.equal(only.rows.length, 3); assert.equal(only.counts.learning, 1);
  });
  it("never offers an unproven amount, or stock that can't be planned", () => {
    assert.equal(spare(batch(), 0), "3000"); assert.equal(spare(batch({ safe: { ...batch().safe!, unproven: "growing" } }), 0), "0");
    assert.equal(spare(batch({ eligible: "1250" }), 0), "1250"); assert.equal(spare(batch({ eligible: "0" }), 0), "0"); assert.equal(spare(batch({ safe: null }), 0), "0");
    assert.equal(atLevel(item("Opened", [batch({ eligible: "0" })]), 0).group, "watch");
  });
  it("splits stock into parts that always add up", () => {
    for (const row of view.items) for (const level of levels) {
      const parts = split(row, row.batches, level), [stock, used, kept, free] = [parts.stock, parts.used, parts.kept, parts.spare].map(Number);
      assert.equal(used + kept + free, stock, row.name); assert(Math.min(used, kept, free) >= 0, `${row.name} ${JSON.stringify(parts)}`);
    }
  });
  it("says how long a batch would take to use", () => {
    const { days, needed } = useUp(item("Cream"), batch(), 0, asOf.toISOString());
    assert.equal(days, 2.5); assert(Math.abs(needed! - (2.5 + 5000 / 2800)) < 1e-9);
    assert.equal(useUp(item("Still", [batch()], { dailyUse: "0" }), batch(), 0, asOf.toISOString()).needed, null);
  });
});

describe("what it tells the manager", () => {
  it("adds up only known costs, and counts the rest", () => {
    const rows = [item("A", [batch({ unitCost: "0.0062" }), batch({ code: "C" })]), item("B", [batch({ safe: null, unitCost: "9" })])];
    assert.deepEqual(spareValue(rows, 0, "GBP"), { money: { minorUnits: "1860", currency: "GBP" }, unknown: 1 });
    assert.deepEqual(spareValue([item("A")], 0, "GBP"), { money: null, unknown: 1 }); assert.deepEqual(spareValue(rows, 3, "GBP"), { money: null, unknown: 0 });
  });
  it("reports past replays as they were, misses included", () => {
    assert.deepEqual(trackRecord([item("A", [batch(), batch({ code: "C" })]), item("B", [batch({ safe: null })])]), { passed: 38, tested: 40 });
    for (const { safe } of view.items.flatMap(row => row.batches)) if (safe) { assert.equal(safe.record.length, safe.tested); assert.equal([...safe.record].filter(mark => mark === "1").length, safe.passed); }
  });
  it("points at the next useful step, and stops repeating a batch that is planned", () => {
    assert.deepEqual(notices(view.items, 0).map(row => [row.kind, row.item.name, row.also]), [["first", "Greek yoghurt", 2], ["sturdy", "Chicken thighs", 0], ["count", "Baby spinach", 0], ["growing", "Whole milk", 0]]);
    const planned = item("A", [batch({ plan: { kind: "REDISTRIBUTE", status: "PLANNED", quantity: "3000", revision: 1 } })]), closed = item("A", [batch({ plan: { kind: "REDISTRIBUTE", status: "COMPLETED", quantity: "3000", revision: 2 } })]);
    assert.deepEqual(notices([planned], 0), []); assert.equal(notices([closed], 0)[0].kind, "first"); assert.deepEqual(notices([], 0), []);
  });
});
