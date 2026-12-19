import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Decimal } from "@/lib/inventory/quantities";
import { byDeadline, drawOldestFirst, drawSinceCount, type Lot } from "@/lib/stock/fefo";
import { stockOutlook, type StockNow } from "@/lib/stock/outlook";

const DAY = 86_400_000;
const at = (iso: string) => Date.parse(iso);
const lot = (code: string, quantity: string | number, deadline: string | null = null, extra: Partial<Lot> = {}): Lot =>
  ({ code, quantity: new Decimal(quantity), deadline: deadline ? at(deadline) : null, kind: deadline ? "use_by" : "none", arrivedAt: 0, ...extra });
// Milk used at a steady 2 litres a day, last counted on Monday 14 December at 10:00.
const counted = at("2026-12-14T10:00:00Z");
const checks = (closing = "10000", used = "2000", end = counted) => [2, 1].map(ago => ({
  productId: "milk", unit: "ML", startAt: new Date(end - ago * DAY), endAt: new Date(end - (ago - 1) * DAY),
  closingQuantity: closing, totalConsumptionQuantity: used, dataQuality: "ESTIMATED", qualityFlags: [] as string[], stockout: false,
}));
const now = (lots: Lot[], extra: Partial<StockNow> = {}): StockNow => ({ lots, held: new Decimal(0), recordedUse: new Decimal(0), ...extra });
function ready(stock: StockNow, asOf: string, history = checks()) {
  const result = stockOutlook(history, stock, new Date(asOf), "UTC");
  assert(result.state === "ready", result.state === "unavailable" ? result.reason : ""); return result;
}

describe("live stock estimate with expiry", () => {
  it("follows the milk example: delivery, waste, expected use and a batch that expires", () => {
    // 10 l counted, 0.5 l wasted, 6 l delivered on Tuesday. Two days of use leave 11.5 l.
    const result = ready(now([lot("B", 6500, "2026-12-24T00:00:00Z", { arrivedAt: at("2026-12-15T10:00:00Z") }), lot("A", 9000, "2026-12-18T00:00:00Z")]), "2026-12-16T10:00:00Z");
    assert.equal(result.stock, "11500"); assert.equal(result.recorded, "15500"); assert.equal(result.uncertain, false);
    // A has 5 l left and 38 hours to go: 3.17 l gets used and 1.83 l expires.
    assert.deepEqual(result.losses, [{ code: "A", quantity: "1833.333333", at: "2026-12-18T00:00:00.000Z", likely: true }]);
    // B then lasts 3.25 days, so stock ends on Monday 21st rather than Tuesday 22nd.
    assert.equal(result.runsOutAt, "2026-12-21T06:00:00.000Z");
    assert.equal(result.projections[1].endAt, "2026-12-21T00:00:00Z"); assert.equal(result.projections[1].balance, "500");
  });
  it("counts recorded use once, not again as expected use", () => {
    const result = ready(now([lot("A", 7000)], { recordedUse: new Decimal(3000) }), "2026-12-16T10:00:00Z");
    assert.equal(result.stock, "6000"); // 10 l - 3 l recorded - 1 l still unrecorded.
    assert.equal(ready(now([lot("A", 1000)], { recordedUse: new Decimal(9000) }), "2026-12-16T10:00:00Z").stock, "1000");
  });
  it("does not turn a burst of use between close counts into a daily rate", () => {
    // Two intervals five minutes apart used 3 l each: 864 l a day if scaled up.
    const close = (end: number, minutes: number) => [2, 1].map(ago => ({ ...checks("14000", "3000")[0], startAt: new Date(end - ago * minutes * 60_000), endAt: new Date(end - (ago - 1) * minutes * 60_000) }));
    const stock = now([lot("A", 14000, "2026-12-16T00:00:00Z")]);
    const burst = ready(stock, "2026-12-14T11:00:00Z", close(counted, 5));
    assert.equal(burst.shortHistory, true); assert.equal(burst.stock, "14000"); assert(burst.losses.every(loss => !loss.likely));
    // Two half-day intervals cover a full day, so the estimate starts.
    const full = ready(stock, "2026-12-14T11:00:00Z", close(counted, 720));
    assert.equal(full.shortHistory, false); assert.equal(full.stock, "13750");
    assert.equal(ready(stock, "2026-12-14T11:00:00Z", close(counted, 719)).shortHistory, true);
  });
  it("is less certain after two days and stops after seven", () => {
    const stock = now([lot("A", 90000)]);
    assert.equal(ready(stock, "2026-12-16T10:00:00Z").uncertain, false); assert.equal(ready(stock, "2026-12-16T10:00:01Z").uncertain, true);
    assert.equal(ready(stock, "2026-12-21T10:00:00Z").uncertain, true);
    const late = stockOutlook(checks(), stock, new Date("2026-12-21T10:00:01Z"), "UTC");
    assert(late.state === "unavailable"); assert.equal(late.reason, "check_needed"); assert.equal(late.recorded, "90000");
  });
  it("starts again when a delivery follows an empty count", () => {
    // Counted empty on Monday; 5 l arrived on Tuesday, so only one day of use applies.
    const history = checks().concat(checks("0", "2000", counted).slice(1).map(row => ({ ...row, startAt: new Date(counted), endAt: new Date(counted + DAY), stockout: true })));
    const result = ready(now([lot("B", 5000, null, { arrivedAt: counted + 2 * DAY })]), "2026-12-17T10:00:00Z", history);
    assert.equal(result.stock, "3000");
  });
  it("says stock may have run out instead of going negative", () => {
    const result = ready(now([lot("A", 1000)]), "2026-12-16T10:00:00Z", checks("1000"));
    assert.equal(result.stock, "0"); assert.equal(result.runsOutAt, "2026-12-14T22:00:00.000Z");
    assert(Number(result.projections[0].balance) < 0);
  });
  it("reports stock already past its use-by, and nothing usable when that is all there is", () => {
    const mixed = ready(now([lot("OLD", 9000, "2026-12-16T00:00:00Z"), lot("NEW", 4000)]), "2026-12-16T10:00:00Z");
    assert.equal(mixed.recorded, "4000"); assert.equal(mixed.expired[0].code, "OLD");
    // 38 hours of use came from OLD before it expired, then 10 hours from NEW.
    assert.equal(mixed.expired[0].quantity, "5833.333333"); assert.equal(mixed.stock, "3166.666667");
    const none = stockOutlook(checks(), now([lot("OLD", 9000, "2026-12-16T00:00:00Z")]), new Date("2026-12-16T10:00:00Z"), "UTC");
    assert(none.state === "unavailable"); assert.equal(none.reason, "out_of_stock"); assert.equal(none.expired[0].quantity, "9000");
  });
  it("treats best-before as quality, and reports undated and held stock separately", () => {
    const result = ready(now([lot("BB", 9000, "2026-12-15T00:00:00Z", { kind: "best_before" }), lot("?", 4000, null, { kind: "unknown" })], { held: new Decimal(700) }), "2026-12-14T10:00:00Z");
    assert.equal(result.stock, "13000"); assert.deepEqual(result.losses, []); assert.equal(result.undated, "4000"); assert.equal(result.held, "700");
    const later = ready(now([lot("BB", 9000, "2026-12-15T00:00:00Z", { kind: "best_before" })]), "2026-12-15T10:00:00Z");
    assert.equal(later.pastBestBefore[0].quantity, "7000"); assert.deepEqual(later.expired, []);
  });
  it("expires everything dated when nothing is used, and never dates undated stock", () => {
    const idle = checks("5000", "0");
    const dated = ready(now([lot("A", 2000, "2026-12-20T00:00:00Z"), lot("B", 3000, "2026-12-22T00:00:00Z")]), "2026-12-14T10:00:00Z", idle);
    assert.equal(dated.runsOutAt, "2026-12-22T00:00:00.000Z"); assert.deepEqual(dated.losses.map(loss => loss.quantity), ["2000", "3000"]);
    const undated = ready(now([lot("A", 2000)]), "2026-12-14T10:00:00Z", idle);
    assert.equal(undated.runsOutAt, null); assert.equal(undated.stock, "2000");
  });
  it("does not warn about tiny, part-piece or distant losses, but still counts them", () => {
    const losses = (quantity: number, deadline: string, unit = "ML") => ready(now([lot("A", quantity, deadline)]), "2026-12-14T10:00:00Z", checks().map(row => ({ ...row, unit }))).losses;
    const soon = "2026-12-19T10:00:00Z"; // Five days use 10,000.
    assert.equal(losses(10400, soon)[0].likely, false); assert.equal(losses(10600, soon)[0].likely, true);
    assert.equal(losses(1e6, "2027-01-20T00:00:00Z")[0].likely, false);
    const eggs = stockOutlook(checks("3", "1").map(row => ({ ...row, unit: "EACH" })), now([lot("A", "2.5", "2026-12-16T10:00:00Z")]), new Date(counted), "UTC");
    assert(eggs.state === "ready"); assert.equal(eggs.losses[0].quantity, "0.5"); assert.equal(eggs.losses[0].likely, false);
  });
});

describe("one-pass oldest-first method", () => {
  // A repeatable pseudo-random source keeps failures reproducible.
  let seed = 7; const random = (max: number) => { seed = (seed * 48271) % 2147483647; return seed % max; };
  const round = (value: { toString(): string }) => Number(Number(value.toString()).toFixed(3));

  it("matches a slow minute-by-minute simulation on 300 random kitchens", () => {
    const MINUTE = 60_000, rate = 60; // One unit a second keeps every event on a whole minute.
    for (let run = 0; run < 300; run++) {
      const perMinute = run % 10 === 0 ? 0 : rate * (1 + random(3)), until = 240 * MINUTE, count = 60 * MINUTE;
      const lots = Array.from({ length: 1 + random(6) }, (_, n) => ({
        code: String(n), quantity: new Decimal((1 + random(60)) * 180), arrivedAt: random(80) * MINUTE, deadline: random(4) ? random(300) * MINUTE : null,
        kind: (["use_by", "use_by", "best_before"] as const)[random(3)],
      })).map(item => ({ ...item, kind: item.deadline === null ? "none" as const : item.kind })) as Lot[];
      const slow = [...lots].sort(byDeadline).map(item => ({ item, left: Number(item.quantity), lost: 0 }));
      // Anything dated after the calculation time is already in the ledger, so usable from then.
      const here = (item: Lot, minute: number) => minute >= 60 || minute * MINUTE >= item.arrivedAt;
      for (let minute = 0; minute <= 240; minute++) {
        for (const row of slow) if (row.item.kind === "use_by" && row.item.deadline! <= minute * MINUTE && here(row.item, minute)) { row.lost += row.left; row.left = 0; }
        if (minute === 240) break;
        let need = perMinute;
        for (const row of slow) { const take = here(row.item, minute) ? Math.min(need, row.left) : 0; row.left -= take; need -= take; }
      }
      const perMs = new Decimal(perMinute).div(MINUTE), since = drawSinceCount(lots, 0, count, perMs), ahead = drawOldestFirst(since.left, count, until, perMs);
      for (const row of slow) {
        const lost = [...since.expired, ...ahead.expired].find(item => item.lot.code === row.item.code), left = ahead.left.find(item => item.code === row.item.code);
        assert.equal(round(lost?.quantity ?? 0), round(row.lost), `run ${run} lot ${row.item.code} lost`);
        assert.equal(round(left?.quantity ?? 0), round(row.left), `run ${run} lot ${row.item.code} left`);
      }
    }
  });
  it("handles thousands of batches without stepping through time", () => {
    const lots = Array.from({ length: 20_000 }, (_, n) => ({ ...lot(String(n), 10), deadline: n * 1000 + 500, kind: "use_by" as const }));
    const started = performance.now(), result = drawOldestFirst([...lots].sort(byDeadline), 0, Infinity, new Decimal("0.001"));
    assert.equal(result.expired.length + result.left.length, 20_000); assert(performance.now() - started < 2000);
  });
});
