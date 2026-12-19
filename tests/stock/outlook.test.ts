import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Decimal } from "@/lib/inventory/quantities";
import { stockOutlook as forecast } from "@/lib/stock/outlook";
import { observedTime, outlookAmount } from "@/components/stock/consumption-format";

const asOf = new Date("2026-12-18T12:00:00Z");
const check = (start: string, end: string, used: string, closing = "3000") => ({
  productId: "rice", unit: "G", startAt: new Date(start), endAt: new Date(end),
  closingQuantity: closing, totalConsumptionQuantity: used, dataQuality: "ESTIMATED", qualityFlags: [] as string[], stockout: false,
});
const history = (closing = "3000") => [
  check("2026-12-10T00:00:00Z", "2026-12-14T00:00:00Z", "8000", "12000"),
  check("2026-12-14T00:00:00Z", "2026-12-18T12:00:00Z", "9000", closing),
];

// Undated stock matching the latest count, so these cases isolate the usage rate.
type Row = Omit<ReturnType<typeof check>, "totalConsumptionQuantity"> & { totalConsumptionQuantity: string | null };
function stockOutlook(checks: Row[], at: Date, zone: string, historical = false) {
  const latest = [...checks].sort((a, b) => b.endAt.getTime() - a.endAt.getTime())[0];
  const lots = [{ code: "A", quantity: new Decimal(latest?.closingQuantity ?? 0), deadline: null, kind: "none" as const, arrivedAt: 0 }];
  return forecast(checks, { lots, held: new Decimal(0), recordedUse: new Decimal(0) }, at, zone, historical);
}

describe("end-of-week stock outlook", () => {
  it("shows remaining stock or unmet quantity using a time-weighted pace", () => {
    const shortage = stockOutlook(history(), asOf, "Europe/London");
    assert.equal(shortage.state, "ready");
    if (shortage.state !== "ready") return;
    assert.equal(shortage.balance, "-2000");
    assert.equal(shortage.dailyUse, "2000");
    assert.equal(shortage.weekEndAt, "2026-12-21T00:00:00Z");
    assert.equal(shortage.early, true); // Month-end extends beyond the observed history.
    assert.deepEqual(shortage.projections.map(p=>[p.period,p.endAt,p.balance]),[
      ["daily","2026-12-19T00:00:00Z","2000"],
      ["weekly","2026-12-21T00:00:00Z","-2000"],
      ["monthly","2027-01-01T00:00:00Z","-24000"],
    ]);
    assert.equal(shortage.projections[1].early,false);assert.equal(shortage.projections[2].early,true);
    const remaining = stockOutlook(history("8000"), asOf, "Europe/London");
    assert(remaining.state === "ready");
    assert.equal(remaining.balance, "3000");
    const empty = stockOutlook(history("5000"), asOf, "Europe/London");
    assert(empty.state === "ready");
    assert.equal(empty.balance, "0");
  });
  it("weights recent consumption and elapsed time with a seven-day half-life", () => {
    const result = stockOutlook([
      check("2026-12-10T12:00:00Z", "2026-12-11T12:00:00Z", "1000"),
      check("2026-12-11T12:00:00Z", "2026-12-18T12:00:00Z", "14000"),
    ], asOf, "Europe/London");
    assert(result.state === "ready");
    // (0.5 * 1000 + 14000) / (0.5 * 1 + 7) days.
    assert.equal(result.dailyUse, "1933.333333");
  });
  it("waits for two usage intervals rather than predicting from one or a baseline", () => {
    const short = [check("2026-12-18T11:58:47Z", asOf.toISOString(), "2000")];
    assert.equal(stockOutlook(short, asOf, "UTC").state, "unavailable");
    assert.equal(stockOutlook([{ ...history()[1], dataQuality: "BASELINE", totalConsumptionQuantity: null }], asOf, "UTC").state, "unavailable");
    assert.equal(stockOutlook([history()[1]], asOf, "UTC").state, "unavailable");
  });
  it("predicts after three same-day checks using both intervals and actual elapsed time", () => {
    const rows = [
      { ...check("2026-12-18T08:00:00Z", "2026-12-18T08:00:00Z", "0", "5000"), dataQuality: "BASELINE", totalConsumptionQuantity: null },
      check("2026-12-18T08:00:00Z", "2026-12-18T10:00:00Z", "1000", "4000"),
      check("2026-12-18T10:00:00Z", "2026-12-18T12:00:00Z", "500", "3500"),
    ];
    assert.equal(stockOutlook(rows.slice(0, 2), asOf, "UTC").state, "unavailable");
    const result = stockOutlook(rows, asOf, "UTC");
    assert(result.state === "ready");
    assert.equal(result.early, true); assert.equal(result.sampleChecks, 3);
    const olderWeight = 2 ** (-2 / (24 * 7));
    const expectedRate = (1000 * olderWeight + 500) / (2 * olderWeight + 2) * 24;
    assert(Math.abs(Number(result.dailyUse)-expectedRate)<0.000001);
    assert(Math.abs(Number(result.balance)-(3500-expectedRate*2.5))<0.000001);
    assert.equal(observedTime(result.historyDays), "4 hours");
  });
  it("allows short intervals after the third check without pretending they were days", () => {
    const result = stockOutlook([
      check("2026-12-18T11:57:34Z", "2026-12-18T11:58:47Z", "1", "3001"),
      check("2026-12-18T11:58:47Z", "2026-12-18T12:00:00Z", "1", "3000"),
    ], asOf, "UTC");
    assert(result.state === "ready");
    assert.equal(result.early, true); assert.equal(result.sampleChecks, 3);
    assert.equal(result.dailyUse, "1183.561644");
    assert.equal(observedTime(result.historyDays), "2.4 minutes");
    assert.equal(observedTime(20 / 86400), "20 seconds");
    assert.equal(observedTime(1), "1 day");
  });
  it("does not derive intervals from simultaneous or reversed timestamps", () => {
    for (const startAt of [asOf, new Date(asOf.getTime() + 1)]) {
      const rows = history(); rows[0] = { ...rows[0], startAt, endAt: asOf };
      assert.equal(stockOutlook(rows, asOf, "UTC").state, "unavailable");
    }
  });
  it("requires a consistent count from the last seven days", () => {
    for (const extra of [{ dataQuality: "NEEDS_REVIEW" }, { stockout: true }, { qualityFlags: ["LATE_MOVEMENT"] }]) {
      const rows = history(); rows[1] = { ...rows[1], ...extra };
      assert.equal(stockOutlook(rows, asOf, "UTC").state, "unavailable");
    }
    assert.equal(stockOutlook(history(), new Date("2026-12-25T12:00:00Z"), "UTC").state, "ready");
    const old = stockOutlook(history(), new Date("2026-12-25T12:00:01Z"), "UTC");
    assert(old.state === "unavailable"); assert.equal(old.reason, "check_needed");
    assert.equal(stockOutlook(history(), new Date("2026-12-18T11:59:00Z"), "UTC").state, "unavailable");
    assert.equal(stockOutlook(history(), asOf, "UTC", true).state, "unavailable");
  });
  it("reports empty stock directly even when usage has review or stockout flags", () => {
    for (const extra of [{ stockout: true }, { dataQuality: "NEEDS_REVIEW" }, { dataQuality: "BASELINE", totalConsumptionQuantity: null }]) {
      const original = history("0"), rows = [original[0], { ...original[1], ...extra }];
      const result = stockOutlook(rows, asOf, "UTC");
      assert(result.state === "unavailable"); assert.equal(result.reason, "out_of_stock");
      const later = stockOutlook(rows, new Date("2027-03-18T12:00:00Z"), "UTC");
      assert(later.state === "unavailable"); assert.equal(later.reason, "out_of_stock");
    }
  });
  it("ignores other ingredients, units, old history and unreliable observations", () => {
    const rows = history();
    for (const extra of [{ productId: "milk" }, { unit: "ML" }, { dataQuality: "NEEDS_REVIEW" }, { stockout: true }, { totalConsumptionQuantity: "-1" }]) {
      assert.equal(stockOutlook([{ ...rows[0], ...extra }, rows[1]], asOf, "UTC").state, "unavailable");
    }
    assert.equal(stockOutlook([check("2026-10-01T00:00:00Z", "2026-10-10T00:00:00Z", "9000"), rows[1]], asOf, "UTC").state, "unavailable");
    assert.equal(stockOutlook([rows[0], { ...rows[1], startAt: new Date("2026-12-13T00:00:00Z") }], asOf, "UTC").state, "unavailable");
  });
  it("preserves zero usage and uses the restaurant's Sunday boundary across DST", () => {
    const zero = stockOutlook(history().map(row => ({ ...row, totalConsumptionQuantity: "0" })), asOf, "Europe/London");
    assert(zero.state === "ready"); assert.equal(zero.balance, "3000");
    assert.equal(stockOutlook([], new Date("2027-03-28T11:00:00Z"), "Europe/London").weekEndAt, "2027-03-28T23:00:00Z");
    assert.equal(stockOutlook([], new Date("2027-10-31T12:00:00Z"), "Europe/London").weekEndAt, "2027-11-01T00:00:00Z");
    assert.equal(stockOutlook([], new Date("2026-12-20T16:00:00Z"), "Asia/Tokyo").weekEndAt, "2026-12-27T15:00:00Z");
  });
  it("rounds displayed estimates without hiding a small shortage", () => {
    assert.equal(outlookAmount("-2367.123287671", "G"), "−2.37 kg");
    assert.equal(outlookAmount("-0.01", "G"), "−< 0.01 kg");
    assert.equal(outlookAmount("-0.1", "EACH"), "−1 piece");
    assert.equal(outlookAmount("0", "G"), "0 kg");
    assert.equal(outlookAmount("3000", "ML"), "3 l");
  });
  it("uses local calendar boundaries for all horizons across DST and leap months", () => {
    const forecastAt = (iso:string) => {
      const at=new Date(iso), end=at.getTime(), day=86400000;
      const result=stockOutlook([
        check(new Date(end-2*day).toISOString(),new Date(end-day).toISOString(),"1000","101000"),
        check(new Date(end-day).toISOString(),at.toISOString(),"1000","100000"),
      ],at,"Europe/London");
      assert(result.state==="ready");return result;
    };
    const spring=forecastAt("2027-03-28T00:00:00Z");
    assert.equal(spring.projections[0].endAt,"2027-03-28T23:00:00Z");
    assert.equal(spring.projections[0].balance,"99041.666667");
    assert.equal(spring.projections[2].endAt,"2027-03-31T23:00:00Z");
    const autumn=forecastAt("2027-10-30T23:00:00Z");
    assert.equal(autumn.projections[0].endAt,"2027-11-01T00:00:00Z");
    assert.equal(autumn.projections[0].balance,"98958.333333");
    const leap=forecastAt("2028-02-29T12:00:00Z");
    assert.equal(leap.projections[2].endAt,"2028-03-01T00:00:00Z");
    assert(Date.parse(leap.projections[2].endAt)<Date.parse(leap.projections[1].endAt));
  });
});
