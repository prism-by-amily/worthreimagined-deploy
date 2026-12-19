import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { stockOutlook, type StockOutlook } from "@/lib/stock/outlook";
import { Decimal } from "@/lib/inventory/quantities";
import { deadlineDay, OUTLOOK_PAGE_SIZE, outlookRow, runOutLabel, selectOutlook, type OutlookRow } from "@/lib/stock/outlook-list";

const asOf = new Date("2026-12-18T12:00:00Z");
const day = 86_400_000;
type LotInput = { quantity: string; deadline?: string };
const ready = (left: string, used: string, lots: LotInput[] = [{ quantity: left }], checkedAt = asOf) => {
  const start = checkedAt.getTime();
  const check = (from: number, to: number) => ({ productId: "rice", unit: "G", startAt: new Date(start - from * day), endAt: new Date(start - to * day), closingQuantity: left, totalConsumptionQuantity: used, dataQuality: "ESTIMATED", qualityFlags: [], stockout: false });
  const stock = { held: new Decimal(0), recordedUse: new Decimal(0), lots: lots.map((lot, index) => ({ code: String(index), quantity: new Decimal(lot.quantity), deadline: lot.deadline ? Date.parse(lot.deadline) : null, kind: lot.deadline ? "use_by" as const : "none" as const, arrivedAt: 0 })) };
  return outlookRow({ productId: "rice", unit: "G", name: "Rice", categoryId: null, checkedAt }, stockOutlook([check(2, 1), check(1, 0)], stock, asOf, "Europe/London"), asOf);
};
const unavailable = (reason: Extract<StockOutlook, { state: "unavailable" }>["reason"], expired: StockOutlook["expired"] = []) =>
  outlookRow({ productId: "rice", unit: "G", name: "Rice", categoryId: null, checkedAt: asOf }, { state: "unavailable", reason, weekEndAt: "", recorded: "5", held: "0", undated: "0", pastBestBefore: [], expired }, asOf);

describe("stock outlook list", () => {
  it("estimates when stock runs out from the last count and recent use", () => {
    const row = ready("3000", "1000");
    assert.equal(row.status, "soon"); assert.equal(row.dailyUse, "1000"); assert.equal(row.runsOutAt, "2026-12-21T12:00:00.000Z"); assert.equal(row.early, true); assert.equal(row.estimated, false);
    assert.equal(ready("7000", "1000").status, "soon"); assert.equal(ready("7001", "1000").status, "ok");
  });
  it("keeps estimating as the count ages, and says it is less certain", () => {
    const row = ready("9000", "1000", undefined, new Date(asOf.getTime() - 3 * day));
    assert.equal(row.left, "6000"); assert.equal(row.estimated, true); assert.equal(row.uncertain, true); assert.equal(row.runsOutAt, "2026-12-24T12:00:00.000Z");
  });
  it("shows recorded stock, with no rate or date, until counts cover a day", () => {
    const check = (from: number, to: number) => ({ productId: "oil", unit: "ML", startAt: new Date(asOf.getTime() - from * 60_000), endAt: new Date(asOf.getTime() - to * 60_000), closingQuantity: "14000", totalConsumptionQuantity: "3000", dataQuality: "ESTIMATED", qualityFlags: [], stockout: false });
    const stock = { held: new Decimal(0), recordedUse: new Decimal(0), lots: [{ code: "A", quantity: new Decimal(14000), deadline: null, kind: "none" as const, arrivedAt: 0 }] };
    const row = outlookRow({ productId: "oil", unit: "ML", name: "Olive oil", categoryId: null, checkedAt: new Date(asOf.getTime() - 60 * 60_000) }, stockOutlook([check(70, 65), check(65, 60)], stock, asOf, "UTC"), asOf);
    assert.deepEqual([row.status, row.left, row.estimated, row.dailyUse, row.runsOutAt, row.waste], ["learning", "14000", false, null, null, null]);
    assert.equal(runOutLabel(row, asOf.toISOString(), "UTC"), "Needs a day of counts");
  });
  it("never invents a date without use, or for an absurdly distant one", () => {
    for (const row of [ready("3000", "0"), ready("99999999999999", "0.000001")]) { assert.equal(row.status, "ok"); assert.equal(row.runsOutAt, null); }
    assert.equal(runOutLabel(ready("3000", "0"), asOf.toISOString(), "Europe/London"), "No recent use");
  });
  it("flags stock that lasts but will expire first", () => {
    const row = ready("30000", "1000", [{ quantity: "5000", deadline: "2026-12-20T12:00:00Z" }, { quantity: "6000", deadline: "2026-12-22T12:00:00Z" }, { quantity: "19000" }]);
    assert.equal(row.status, "expiring"); assert.deepEqual(row.waste, { quantity: "7000", at: "2026-12-20T12:00:00.000Z", batches: 2 });
    // Running out stays the headline when both apply; the expiry flag is kept.
    const both = ready("5000", "1000", [{ quantity: "5000", deadline: "2026-12-20T12:00:00Z" }]);
    assert.equal(both.status, "soon"); assert.equal(both.waste?.quantity, "3000"); assert.equal(both.runsOutAt, "2026-12-20T12:00:00.000Z");
  });
  it("maps every reason without a forecast to an action, keeping expired stock visible", () => {
    assert.deepEqual((["out_of_stock", "check_needed", "needs_review", "not_enough_history"] as const).map(reason => unavailable(reason).status), ["out", "check", "review", "learning"]);
    const row = unavailable("check_needed", [{ code: "A", quantity: "2", at: "2026-12-17T00:00:00Z" }]);
    assert.equal(row.expired, "2"); assert.equal(row.left, "5"); assert.equal(row.estimated, false);
  });
  it("counts expiring stock across every status", () => {
    const soon = { ...ready("5000", "1000", [{ quantity: "5000", deadline: "2026-12-20T12:00:00Z" }]), name: "Soon" };
    const check = { ...unavailable("check_needed", [{ code: "A", quantity: "2", at: "2026-12-17T00:00:00Z" }]), name: "Check" };
    const filter = { q: "", categoryId: "", status: "waste" as const, sort: "urgent" as const, page: 1 };
    const result = selectOutlook([check, soon, ready("3000", "1000")], filter);
    assert.equal(result.counts.waste, 2); assert.equal(result.counts.soon, 2); assert.deepEqual(result.items.map(row => row.name), ["Soon", "Check"]);
  });
  it("names the last day stock can be used, not the midnight after it", () => {
    assert.match(deadlineDay("2026-12-18T00:00:00Z", "Europe/London"), /^Thu,? 17 Dec$/); assert.match(deadlineDay("2026-07-18T23:00:00Z", "Europe/London"), /^Sat,? 18 Jul$/);
  });
  it("describes run-out days in the restaurant's time zone", () => {
    const label = (runsOutAt: string, zone = "Europe/London") => runOutLabel({ status: "soon", runsOutAt }, asOf.toISOString(), zone);
    assert.equal(label("2026-12-18T11:00:00Z"), "May have run out"); assert.equal(label("2026-12-18T22:00:00Z"), "Today");
    assert.equal(label("2026-12-18T22:00:00Z", "Asia/Tokyo"), "Tomorrow"); assert.match(label("2026-12-22T09:00:00Z"), /^Tue,? 22 Dec$/);
    assert.equal(label("2027-02-01T09:00:00Z"), "Not within 4 weeks");
  });
  it("puts urgent ingredients first across hundreds, with counts for the whole search", () => {
    const base = ready("3000", "1000");
    const rows: OutlookRow[] = Array.from({ length: 300 }, (_, index) => ({ ...base, productId: String(index), name: `Item ${index}`, categoryId: index % 2 ? "dry" : "cold", status: "ok", runsOutAt: null }));
    rows[250] = { ...rows[250], status: "soon", runsOutAt: "2026-12-20T00:00:00Z" }; rows[270] = { ...rows[270], status: "soon", runsOutAt: "2026-12-19T00:00:00Z" }; rows[299] = { ...rows[299], status: "out" };
    const filter = { q: "", categoryId: "", status: "" as const, sort: "urgent" as const, page: 1 };
    const first = selectOutlook(rows, filter);
    assert.deepEqual(first.items.slice(0, 4).map(row => row.productId), ["299", "270", "250", "0"]);
    assert.equal(first.items.length, OUTLOOK_PAGE_SIZE); assert.equal(first.total, 300);
    const soon = selectOutlook(rows, { ...filter, status: "soon", page: 9 });
    assert.equal(soon.total, 2); assert.equal(soon.page, 1); assert.equal(soon.counts.all, 300); assert.equal(soon.counts.out, 1);
    assert.equal(selectOutlook(rows, { ...filter, categoryId: "dry" }).counts.soon, 0);
    assert.equal(selectOutlook(rows, { ...filter, q: " ITEM 29 " }).total, 11);
    const seen = Array.from({ length: 12 }, (_, page) => selectOutlook(rows, { ...filter, page: page + 1 }).items).flat();
    assert.equal(new Set(seen.map(row => row.productId)).size, 300);
  });
});
