import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { countTotals, expiryDay, groupCounts } from "@/lib/stock/count-review";
import type { CountItem } from "@/lib/stock/views";

const row = (id: string, name: string, expectedQuantity: string | null, extra: Partial<CountItem> = {}): CountItem => ({
  id, batchId: id, containerId: null, container: null, bucket: "AVAILABLE", unit: "G", expectedQuantity, recordedEmpty: expectedQuantity === "0", actualQuantity: null,
  recordedWastage: "0", storageLocationId: null, effectiveDeadlineAt: null,
  batch: { productId: name, internalCode: id, manufacturerBatchNumber: null, storageLocationId: null, quarantineStorageLocationId: null, product: { name, categoryId: null } }, ...extra,
});

describe("stock check review", () => {
  it("groups by ingredient, with usable and earliest-expiring stock first", () => {
    const groups = groupCounts([
      row("held", "Rice", "1", { bucket: "QUARANTINED", effectiveDeadlineAt: "2026-12-19T00:00:00Z" }),
      row("undated", "Rice", "1"), row("milk", "Milk", "1"),
      row("later", "Rice", "1", { effectiveDeadlineAt: "2026-12-25T00:00:00Z" }),
      row("sooner", "Rice", "1", { effectiveDeadlineAt: "2026-12-20T00:00:00Z" }),
    ], {});
    assert.deepEqual(groups.map(group => group.name), ["Milk", "Rice"]);
    assert.deepEqual(groups[1].lines.map(line => line.item.id), ["sooner", "later", "undated", "held"]);
  });
  it("withholds an ingredient total until every row has a valid count", () => {
    const items = [row("a", "Rice", "0.1"), row("b", "Rice", "0.2")];
    const [partial] = groupCounts(items, { a: "0.1", b: "oops" });
    assert.equal(partial.counted, 1); assert.equal(partial.left, null); assert.equal(partial.difference, null);
    const [complete] = groupCounts(items, { a: "0.1", b: "0" });
    assert.equal(complete.recorded, "0.3"); assert.equal(complete.left, "0.1"); assert.equal(complete.difference, "-0.2");
  });
  it("never adds different measurement units", () => {
    assert.equal(groupCounts([row("a", "Rice", "1"), row("b", "Rice", "1", { unit: "EACH" })], {}).length, 2);
  });
  it("does not report missing or invalid counts as unchanged", () => {
    const items = ["same", "lower", "higher", "missing", "invalid"].map(id => row(id, id, "5"));
    assert.deepEqual(countTotals(items, { same: "5.0", lower: "0", higher: "6", invalid: "-1" }), { total: 5, counted: 3, same: 1, lower: 1, higher: 1, blind: false });
  });
  it("totals a blind count without comparing it to recorded stock", () => {
    const items = [row("a", "Rice", null), row("b", "Rice", null), row("c", "Rice", null)];
    const [group] = groupCounts(items, { a: "100", b: "0", c: "25" });
    assert.equal(group.recorded, null); assert.equal(group.left, "125"); assert.equal(group.difference, null);
    assert.equal(group.lines.every(line => line.counted && line.difference === null), true);
    assert.deepEqual(countTotals(items, { a: "100", b: "0" }), { total: 3, counted: 2, same: 0, lower: 0, higher: 0, blind: true });
  });
  it("shows the printed day rather than the midnight cutoff after it", () => {
    assert.equal(expiryDay("2026-12-19T00:00:00.000Z", "Europe/London"), "2026-12-18");
    assert.equal(expiryDay("2026-07-18T23:00:00.000Z", "Europe/London"), "2026-07-18");
    assert.equal(expiryDay(null, "Europe/London"), null);
  });
});
