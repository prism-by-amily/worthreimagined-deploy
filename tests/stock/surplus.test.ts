import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Decimal } from "@/lib/inventory/quantities";
import type { Lot } from "@/lib/stock/fefo";
import { stockOutlook, type StockNow } from "@/lib/stock/outlook";
import { sampleKitchen } from "@/lib/stock/sample-kitchen";
import { cautiousUse, surplusAdvice, type Use } from "@/lib/stock/surplus";

const DAY = 86_400_000, counted = Date.parse("2026-12-18T00:00:00Z");
const lot = (code: string, quantity: number, inDays: number | null, kind: Lot["kind"] = inDays === null ? "none" : "use_by"): Lot =>
  ({ code, quantity: new Decimal(quantity), deadline: inDays === null ? null : counted + inDays * DAY, kind, arrivedAt: 0 });
function advise(daily: number[], lots: Lot[], { later = 0, unit = "G", now = {} as Partial<StockNow> } = {}) {
  const checks = daily.map((used, i) => ({ productId: "p", unit, startAt: new Date(counted - (daily.length - i) * DAY), endAt: new Date(counted - (daily.length - i - 1) * DAY),
    closingQuantity: "1", totalConsumptionQuantity: String(used), dataQuality: "ESTIMATED", qualityFlags: [], stockout: false }));
  const asOf = new Date(counted + later), stock = { lots, held: new Decimal(0), recordedUse: new Decimal(0), ...now };
  return surplusAdvice(checks, stock, asOf, stockOutlook(checks, stock, asOf, "UTC"));
}
const days = (count: number, use = 3000) => Array.from({ length: count }, (_, i) => use * [0.9, 1.1, 1, 0.85, 1.15][i % 5]);
function ready(result: ReturnType<typeof advise>) { assert(result?.state === "ready", JSON.stringify(result)); return result.batches; }

describe("safe to give away", () => {
  it("keeps more back than average use, and says how often the limit held", () => {
    const [chicken] = ready(advise(days(42), [lot("CHICKEN", 20000, 4)]));
    // Average use leaves about 8 kg. Busier days could need some of it.
    assert(Math.abs(Number(chicken.leftover) - 8000) < 300); assert(Number(chicken.quantity) > 5000 && Number(chicken.quantity) < Number(chicken.leftover) - 500);
    assert.equal(Number(chicken.quantity) % 10, 0); assert.equal(chicken.unproven, null); assert(chicken.tested >= 10 && chicken.passed >= chicken.tested * .95);
  });
  it("waits for 14 days of counts, and is only proven from 28", () => {
    assert.deepEqual(advise(days(13), [lot("A", 20000, 4)]), { state: "learning", days: 13 });
    assert.equal(ready(advise(days(14), [lot("A", 20000, 4)]))[0].unproven, "days");
    assert.equal(ready(advise(days(27), [lot("A", 20000, 4)]))[0].unproven, "days");
    assert.equal(ready(advise(days(28), [lot("A", 20000, 4)]))[0].unproven, null);
  });
  it("asks for a new count after two days, and is silent when nothing is at risk", () => {
    assert.deepEqual(advise(days(42), [lot("A", 30000, 5)], { later: 2 * DAY + 1 }), { state: "count_again" });
    assert.equal(advise(days(42), [lot("A", 6000, 4)]), null); assert.equal(advise(days(42), [lot("A", 90000, null)]), null);
  });
  it("gives nothing away when a busy run could use it all", () => {
    const [batch] = ready(advise(days(42), [lot("A", 13000, 4)]));
    assert(Number(batch.leftover) > 500); assert.equal(batch.quantity, "0");
  });
  it("never calls it proven while use keeps growing", () => {
    const growing = days(42, 1000).map((used, i) => used * 1.03 ** i);
    assert.equal(ready(advise(growing, [lot("A", 60000, 4)]))[0].unproven, "growing");
  });
  it("does not trust very uneven use shared between batches", () => {
    const uneven = Array.from({ length: 42 }, (_, i) => [1200, 5200, 2600, 900, 4600, 3400][i % 6]);
    const several = ready(advise(uneven, [lot("A", 30000, 2), lot("B", 30000, 5)]));
    assert.deepEqual(several.map(batch => batch.unproven), ["uneven", "uneven"]);
    assert.equal(ready(advise(uneven, [lot("A", 40000, 4)]))[0].unproven, null);
  });
  it("counts part of a day as a whole day's service", () => {
    const amount = (inDays: number) => Number(ready(advise(days(42), [lot("A", 20000, inDays)]))[0].quantity);
    assert.equal(amount(3.2), amount(4)); assert(amount(3) > amount(3.2));
  });
  it("keeps enough for a busy run that starts after an earlier batch expires", () => {
    const [, second] = ready(advise(days(42), [lot("A", 10000, 2), lot("B", 20000, 5)]));
    const [alone] = ready(advise(days(42), [lot("B", 20000, 3)]));
    // B serves the three days after A, so it needs at least the same margin as a three-day batch.
    assert(Number(second.quantity) <= Number(alone.quantity)); assert(Number(second.quantity) > 0);
  });
  it("ignores best-before stock as a backup, and excludes expired and undated stock", () => {
    const result = ready(advise(days(42), [lot("OLD", 5000, -1), lot("BB", 5000, 1, "best_before"), lot("A", 20000, 4), lot("?", 9000, null, "unknown")]));
    assert.deepEqual(result.map(batch => batch.code), ["A"]);
    assert.equal(result[0].quantity, ready(advise(days(42), [lot("A", 20000, 4)]))[0].quantity);
  });
  it("rounds down to whole pieces and keeps a margin when counts never vary", () => {
    const [eggs] = ready(advise(Array.from({ length: 42 }, () => 30), [lot("EGGS", 200, 4)], { unit: "EACH" }));
    assert(Number.isInteger(Number(eggs.quantity))); assert(Number(eggs.quantity) < 80 && Number(eggs.quantity) > 50);
  });
  it("uses recorded use since the count once, and still leaves the cautious amount", () => {
    const base = Number(ready(advise(days(42), [lot("A", 20000, 4)]))[0].quantity);
    const later = Number(ready(advise(days(42), [lot("A", 17000, 4)], { later: DAY, now: { recordedUse: new Decimal(3000) } }))[0].quantity);
    assert(Math.abs(later - base) < 400, `${later} and ${base}`);
  });
});

describe("replaying past forecasts", () => {
  const history = (daily: number[]): Use[] => daily.map((used, i) => ({ start: i * DAY, end: (i + 1) * DAY, days: 1, used }));
  it("scores each past forecast only with what was known at the time", () => {
    const calm = days(30), before = cautiousUse(history(calm), 30 * DAY, 3)!;
    const spike = cautiousUse(history([...calm, 30000, 30000, 30000]), 33 * DAY, 3)!;
    // A later spike adds failures. It cannot rewrite the forecasts that came before it.
    assert.equal(before.passed, before.tested); assert.equal(spike.tested, before.tested + 3); assert.equal(spike.passed, before.passed);
    assert(spike.amount > before.amount * 2);
  });
  it("protects simulated kitchens about 95% of the time, where average use protects half", () => {
    let seed = 11; const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const normal = () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
    const kitchens = [() => 3000 * Math.max(0, 1 + .2 * normal()), () => 3000 * Math.max(0, 1 + .45 * normal()), (day: number) => 3000 * (day % 7 >= 5 ? 1.8 : .68) * Math.max(0, 1 + .2 * normal())];
    for (const use of kitchens) {
      let safe = 0, average = 0; const runs = 400;
      for (let run = 0; run < runs; run++) {
        const start = Math.floor(random() * 7), length = 1 + Math.floor(random() * 5), past = Array.from({ length: 35 }, (_, i) => use(start + i));
        const real = Array.from({ length }, (_, i) => use(start + 35 + i)).reduce((a, b) => a + b, 0);
        if (real <= cautiousUse(history(past), 35 * DAY, length)!.amount) safe++;
        if (real <= past.reduce((a, b) => a + b, 0) / 35 * length) average++;
      }
      assert(safe / runs > .92, `held ${safe} of ${runs}`); assert(average / runs < .65);
    }
  });
});

describe("sample kitchen", () => {
  it("shows every state at any time of day, and marks its batches as samples", () => {
    for (const time of ["2026-12-18T00:30:00Z", "2026-12-18T15:00:00Z", "2027-03-27T23:30:00Z"]) {
      const [chicken, yoghurt, milk, tomatoes] = sampleKitchen(new Date(time), "Europe/London").map(item => item.surplus);
      assert(chicken?.state === "ready" && chicken.batches[0].unproven === null && Number(chicken.batches[0].quantity) > 0);
      assert(yoghurt?.state === "ready" && yoghurt.batches.length === 2);
      assert(milk?.state === "ready" && milk.batches[0].unproven === "growing"); assert(tomatoes?.state === "learning");
      for (const batch of [...chicken.batches, ...yoghurt.batches, ...milk.batches]) assert.match(batch.code, /^SAMPLE-/);
    }
  });
});
