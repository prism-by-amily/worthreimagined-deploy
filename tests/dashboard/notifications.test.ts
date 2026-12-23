import assert from "node:assert/strict";
import { test } from "node:test";
import { expiryDates, expirySearch } from "@/lib/expiry/presentation";
import { buildNotices, type DateReminders, type NoticeSources } from "@/lib/notifications/notifications";

const asOf = "2026-07-14T09:00:00Z", zone = "Europe/London";
const dates = (extra: Partial<DateReminders> = {}): DateReminders => ({ pastUseBy: 0, pastBestBefore: 0, undated: 0, useByToday: 0, useByTomorrow: 0, ...extra });
const quiet: NoticeSources = { dates: dates(), approvals: { count: 0, oldest: null }, plans: { count: 0, first: null }, counts: { due: 0, urgent: 0 } };
const build = (extra: Partial<NoticeSources>) => buildNotices({ ...quiet, ...extra }, asOf, zone);

test("one line per job, safety first", () => {
  const { items, missing } = build({
    dates: dates({ pastUseBy: 20, pastBestBefore: 1, undated: 1, useByToday: 1 }), approvals: { count: 1, oldest: "2026-07-14T08:20:00Z" },
    plans: { count: 1, first: { product: "Rice", code: "B-1", dueAt: "2026-07-13T16:00:00Z" } }, counts: { due: 5, urgent: 1 },
  });
  assert.deepEqual(items.map((item) => item.kind), ["expired", "use-by", "approval", "plan", "count", "quality", "undated"]);
  assert.deepEqual(items.filter((item) => item.urgent).map((item) => item.kind), ["expired", "use-by"]);
  assert.equal(items[0].title, "Take 20 batches out of use"); assert.deepEqual(missing, []);
});
test("nothing to do is only claimed when everything loaded", () => {
  assert.deepEqual(build({}), { items: [], missing: [] });
  assert.deepEqual(build({ dates: null, plans: null }).missing, ["date reminders", "expiry plans"]);
  assert.deepEqual(build({ approvals: null, counts: null }).missing, ["waiting approvals", "today’s counts"]);
});
test("staff get their counts and no hint of anything else", () => {
  assert.deepEqual(buildNotices({ counts: { due: 2, urgent: 0 } }, asOf, zone).items.map((item) => item.kind), ["count"]);
  assert.deepEqual(buildNotices({ counts: null }, asOf, zone), { items: [], missing: ["today’s counts"] });
});
test("use-by wording and links match the list they open", () => {
  const line = (today: number, tomorrow: number) => build({ dates: dates({ useByToday: today, useByTomorrow: tomorrow }) }).items[0];
  assert.equal(line(1, 0).title, "1 batch reaches its use-by date today"); assert.equal(line(1, 0).detail, "Use or plan it first.");
  assert.equal(line(2, 3).title, "2 batches reach their use-by date today"); assert.match(line(2, 3).detail, /^3 more tomorrow/);
  assert.equal(line(0, 1).title, "1 batch reaches its use-by date tomorrow"); assert.equal(line(0, 1).urgent, false);
  for (const [today, tomorrow, view] of [[1, 0, "today"], [1, 1, "three-days"], [0, 1, "three-days"]] as const) {
    const search = expirySearch(Object.fromEntries(new URL(line(today, tomorrow).href, "http://x").searchParams));
    assert.equal(search.view, view); assert.equal(search.dateType, "use-by");
  }
});
test("times are the restaurant's, and an overdue plan opens its own batch", () => {
  const approval = (count: number, oldest: string) => build({ approvals: { count, oldest } }).items[0];
  assert.equal(approval(1, "2026-07-14T08:20:00Z").detail, "Submitted today at 09:20.");
  assert.equal(approval(3, "2026-07-13T23:30:00Z").detail, "Oldest submitted today at 00:30."); assert.equal(approval(3, asOf).title, "Approve 3 stock checks");
  assert.match(approval(1, "2026-07-13T12:00:00Z").detail, /Mon,? 13 Jul at 13:00/);
  const plan = build({ plans: { count: 3, first: { product: "Milk & cream", code: "B 1&2", dueAt: "2026-07-14T07:00:00Z" } } }).items[0];
  assert.equal(plan.title, "Finish 3 overdue plans"); assert.equal(plan.detail, "Start with Milk & cream, due today at 08:00.");
  assert.equal(new URL(plan.href, "http://x").searchParams.get("q"), "B 1&2");
});
test("tomorrow is a calendar day, including when the clocks change", () => {
  assert.equal(expiryDates("2026-10-24T22:30:00Z", zone).tomorrow.toISOString(), "2026-10-25T00:00:00.000Z");
  assert.equal(expiryDates("2026-10-24T23:30:00Z", zone).tomorrow.toISOString(), "2026-10-26T00:00:00.000Z");
});
