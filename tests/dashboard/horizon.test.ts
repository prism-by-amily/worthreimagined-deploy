import assert from "node:assert/strict";
import { test } from "node:test";
import { buildHorizon, dayHref, dayTotal, HORIZON_DAYS, horizonHeadline, nextSteps, type DatedBatch } from "@/lib/dashboard/horizon";
import { expiryViews } from "@/lib/expiry/presentation";

const asOf = "2026-12-20T12:00:00Z", zone = "Europe/London";
const batch = (name: string, at: string, kind: DatedBatch["kind"] = "use_by", opened = false): DatedBatch => ({ code: `WR-${name}`, name, kind, opened, at: new Date(at) });

test("a printed date belongs to the day it ends, in the restaurant's time zone", () => {
  const { days, later } = buildHorizon([batch("today", "2026-12-21T00:00:00Z"), batch("tomorrow", "2026-12-22T00:00:00Z"), batch("last", "2027-01-03T00:00:00Z"), batch("after", "2027-01-04T00:00:00Z"), batch("past", "2026-12-20T00:00:00Z")], asOf, zone);
  assert.equal(days.length, HORIZON_DAYS); assert.equal(later, 1);
  assert.deepEqual(days.flatMap((day, index) => day.items.map((item) => `${index} ${item.name}`)), ["0 today", "1 tomorrow", "13 last"]);
  assert.deepEqual(days.slice(0, 3).map((day) => day.label), ["Today", "Tomorrow", "Tuesday 22 December"]);
  // Summer time: the date ends at 23:00 UTC, and the clock change on 25 October doesn't move a day.
  const autumn = buildHorizon([batch("before", "2026-10-24T23:00:00Z"), batch("after", "2026-10-26T00:00:00Z")], "2026-10-24T09:00:00Z", zone);
  assert.deepEqual(autumn.days.slice(0, 3).map(dayTotal), [1, 1, 0]);
  assert.equal(buildHorizon([batch("night", "2026-12-21T05:00:00Z")], "2026-12-21T02:00:00Z", "America/New_York").days[0].date, "2026-12-20");
});
test("an opened pack counts on the day its limit falls, and safety dates come first", () => {
  const [day] = buildHorizon([batch("Bread", "2026-12-21T00:00:00Z", "best_before"), batch("Milk", "2026-12-20T15:00:00Z", "use_by", true), batch("Ham", "2026-12-21T00:00:00Z")], asOf, zone).days;
  assert.deepEqual([day.useBy, day.bestBefore], [2, 1]); assert.deepEqual(day.items.map((item) => item.name), ["Ham", "Milk", "Bread"]);
});
test("a busy day keeps its full count while listing a few", () => {
  const [day] = buildHorizon(Array.from({ length: 300 }, (_, index) => batch(String(index), "2026-12-21T00:00:00Z")), asOf, zone).days;
  assert.equal(dayTotal(day), 300); assert.equal(day.items.length, 4);
});
test("the headline says when the next dates fall", () => {
  const say = (...rows: DatedBatch[]) => horizonHeadline(buildHorizon(rows, asOf, zone));
  const at = (day: string) => batch(day, `2026-12-${day}T00:00:00Z`);
  assert.deepEqual(say(at("21"), at("22"), at("24")), { title: "1 batch reaches its date today", detail: "2 more follow in the next 3 days." });
  assert.equal(say(at("21"), at("25")).detail, "Nothing else is due in the next 3 days.");
  assert.deepEqual(say(at("22"), at("22")), { title: "2 batches reach their date tomorrow", detail: "Nothing is due today." });
  assert.equal(say(at("25")).title, "1 batch reaches its date on Thursday 24 December");
  assert.deepEqual(say(batch("x", "2027-02-01T00:00:00Z")), { title: "Nothing reaches its date in the next two weeks", detail: "1 batch has a later date." });
  assert.equal(say().detail, "No batch in stock has a date coming up.");
});
test("next steps put safety first and never invent one", () => {
  const all = nextSteps({ pastUseBy: 1, pastBestBefore: 2, undated: 3 }, { due: 12, urgent: 3 }, 4);
  assert.deepEqual(all.map((step) => step.kind), ["expired", "count", "surplus", "quality", "undated"]);
  assert.equal(all[0].title, "Take 1 batch out of use"); assert.match(all[1].detail, /^3 may run out/);
  assert.deepEqual(nextSteps({ pastUseBy: 0, pastBestBefore: 0, undated: 0 }, { due: 0, urgent: 0 }, 0), []);
  assert.deepEqual(nextSteps(null, null, 0), []);
});
test("every link opens a list that Expiry Management has, and that holds the day", () => {
  const views: string[] = expiryViews.map((view) => view.value);
  const links = [...Array.from({ length: HORIZON_DAYS }, (_, index) => dayHref(index)), ...nextSteps({ pastUseBy: 1, pastBestBefore: 1, undated: 1 }, null, 0).map((step) => step.href)];
  for (const link of links) assert(views.includes(new URL(link, "http://x").searchParams.get("view")!), link);
  assert.deepEqual([0, 1, 3, 4, 7, 8, 13].map(dayHref).map((link) => link.split("=")[1]), ["today", "three-days", "three-days", "week", "week", "month", "month"]);
});
