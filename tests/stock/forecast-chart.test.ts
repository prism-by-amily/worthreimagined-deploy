import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { forecastChartPath, forecastChartPoint, forecastRunOut } from "@/lib/stock/forecast-chart";
import { Decimal } from "@/lib/inventory/quantities";

const input = { stock: "5000", dailyUse: "10000", losses: [] as { quantity: string; at: string }[], runsOutAt: "2026-12-19T00:00:00.000Z" as string | null, startAt: "2026-12-18T12:00:00Z", endAt: "2026-12-19T12:00:00Z" };
describe("interactive stock runway", () => {
  it("shows remaining stock before depletion and a separate shortfall after it", () => {
    assert.deepEqual(forecastChartPoint(input, .25), { fraction: .25, at: "2026-12-18T18:00:00.000Z", remaining: "2500", shortage: "0" });
    assert.deepEqual(forecastChartPoint(input, .75), { fraction: .75, at: "2026-12-19T06:00:00.000Z", remaining: "0", shortage: "2500" });
    const empty = forecastRunOut(input)!;
    assert.equal(empty.fraction, .5); assert.equal(empty.at, "2026-12-19T00:00:00.000Z");
    assert.equal(empty.remaining, "0"); assert.equal(empty.shortage, "0");
  });
  it("clamps interactions to the forecast dates and supports resetting to now", () => {
    assert.equal(forecastChartPoint(input, -1).at, "2026-12-18T12:00:00.000Z");
    assert.equal(forecastChartPoint(input, 2).at, "2026-12-19T12:00:00.000Z");
    assert.equal(forecastChartPoint(input, NaN).remaining, "5000");
    assert.equal(forecastChartPoint(input, 1).shortage, "5000");
  });
  it("does not invent a run-out event for stock that lasts or has zero consumption", () => {
    assert.equal(forecastRunOut({ ...input, dailyUse: "2000", runsOutAt: "2026-12-21T00:00:00Z" }), null);
    const idle = { ...input, dailyUse: "0", runsOutAt: null };
    assert.equal(forecastRunOut(idle), null); assert.equal(forecastChartPoint(idle, .7).remaining, "5000");
    assert.equal(forecastRunOut({ ...input, dailyUse: "5000", runsOutAt: input.endAt })?.fraction, 1);
  });
  it("drops when a batch expires and ends exactly at zero", () => {
    // 1,000 expires at 18:00, leaving 1,500 to use at 10,000 a day.
    const expiring = { ...input, losses: [{ quantity: "1000", at: "2026-12-18T18:00:00.000Z" }], runsOutAt: "2026-12-18T21:36:00.000Z" };
    assert.deepEqual(forecastChartPath(expiring), [{ fraction: 0, remaining: "5000" }, { fraction: .25, remaining: "2500" }, { fraction: .25, remaining: "1500" }, { fraction: .4, remaining: "0" }]);
    assert.equal(forecastChartPoint(expiring, .25).remaining, "1500"); assert.equal(forecastChartPoint(expiring, .5).shortage, "1000");
    assert.deepEqual(forecastChartPath({ ...expiring, dailyUse: "1000", runsOutAt: null }).at(-1), { fraction: 1, remaining: "3000" });
  });
  it("is empty from the start when stock may already have run out", () => {
    const gone = { ...input, stock: "0", runsOutAt: "2026-12-18T09:00:00.000Z" };
    assert.equal(forecastRunOut(gone)?.fraction, 0); assert.equal(forecastChartPoint(gone, .5).shortage, "5000");
  });
  it("keeps very early depletion visible and never displays physically negative stock", () => {
    const fast = { ...input, stock: "700", dailyUse: "11517930", runsOutAt: "2026-12-18T12:00:05.251Z" };
    const empty = forecastRunOut(fast)!;
    assert(empty.fraction > 0 && empty.fraction < .001);
    assert.equal(empty.remaining, "0"); assert.equal(empty.shortage, "0");
    for (let i = 0; i <= 40; i++) {
      const point = forecastChartPoint(input, i / 40);
      assert(new Decimal(point.remaining).gte(0)); assert(new Decimal(point.shortage).gte(0));
      assert(new Decimal(point.remaining).isZero() || new Decimal(point.shortage).isZero());
      assert(new Decimal(point.remaining).minus(point.shortage).eq(new Decimal(5000).minus(new Decimal(10000).mul(i / 40))));
    }
  });
});
