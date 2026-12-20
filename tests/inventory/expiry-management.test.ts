import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { expiryDates, expiryGroup, expiryHref, expirySearch, expiryViewWhere, printedDateStatus, printedDay, printedWhen, suggestedGiveaway } from "@/lib/expiry/presentation";

const asOf = "2026-12-11T12:00:00Z";
const zone = "Europe/London";

describe("printed-date expiry management", () => {
  it("keeps a bottle's one-year printed date without inventing an opening event", () => {
    assert.deepEqual(printedDateStatus("USE_BY", "2027-12-11", asOf, zone), { tone: "later", label: "Use-by in 365 days", days: 365 });
  });

  it("distinguishes overdue safety dates from overdue quality dates", () => {
    assert.equal(printedDateStatus("USE_BY", "2026-12-10", asOf, zone).tone, "expired");
    assert.equal(printedDateStatus("BEST_BEFORE", "2026-12-10", asOf, zone).tone, "review");
    assert.equal(printedDateStatus("USE_BY", "2026-12-11", asOf, zone).label, "Use-by today");
    assert.equal(printedDateStatus("BEST_BEFORE", "2026-12-11", asOf, zone).label, "Best-before today");
  });

  it("never treats unknown dates as current or dates-not-applicable as missing", () => {
    for (const value of [null, "invalid", "2026-02-30"]) assert.equal(printedDateStatus("USE_BY", value, asOf, zone).tone, "unknown");
    assert.equal(printedDateStatus("UNKNOWN", "2027-12-11", asOf, zone).tone, "unknown");
    assert.equal(printedDateStatus("BEST_BEFORE", null, asOf, zone).tone, "unknown");
    assert.deepEqual(printedDateStatus("NOT_APPLICABLE", null, asOf, zone), { tone: "exempt", label: "Printed date not applicable", days: null });
  });

  it("describes each date in short words without hiding unknown or passed dates", () => {
    const when = (type: "USE_BY" | "BEST_BEFORE" | "UNKNOWN" | "NOT_APPLICABLE", date: string | null) => printedWhen(printedDateStatus(type, date, asOf, zone));
    assert.deepEqual(["2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-14"].map((date) => when("USE_BY", date)), ["2 days past", "1 day past", "Today", "Tomorrow", "In 3 days"]);
    assert.equal(when("UNKNOWN", null), "Date needs checking");
    assert.equal(when("NOT_APPLICABLE", null), "Not applicable");
    assert.equal(printedDay("2026-12-14T00:00:00.000Z", asOf), "Mon 14 Dec");
    assert.match(printedDay("2027-01-04", asOf), /4 Jan 2027$/);
  });

  it("puts each batch in one group that agrees with the filters", () => {
    const dates = expiryDates(asOf, zone);
    const group = (date: string) => expiryGroup(printedDateStatus("USE_BY", date, asOf, zone), date, dates);
    assert.deepEqual(["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-14", "2026-12-15", "2026-12-18", "2026-12-19", "2027-01-11", "2027-01-12"].map(group),
      ["expired", "today", "three-days", "three-days", "week", "week", "month", "month", "later"]);
    assert.equal(expiryGroup(printedDateStatus("UNKNOWN", null, asOf, zone), null, dates), "unknown");
  });

  it("accepts only a plain positive amount from a forecast link", () => {
    assert.equal(suggestedGiveaway({ give: "6750" }), "6750");
    assert.equal(suggestedGiveaway({ give: "2.5" }), "2.5");
    for (const give of [undefined, "", "0", "0.0", "-5", "1e9", "Infinity", "2.1234567", "<b>", ["5", "6"]]) assert.equal(suggestedGiveaway({ give }), null);
  });

  it("changes status at the restaurant's local midnight", () => {
    assert.equal(printedDateStatus("USE_BY", "2026-12-11", "2026-12-11T23:59:59Z", zone).tone, "today");
    assert.equal(printedDateStatus("USE_BY", "2026-12-11", "2026-12-12T00:00:00Z", zone).tone, "expired");
    assert.equal(printedDateStatus("USE_BY", "2026-07-05", "2026-07-04T23:30:00Z", zone).days, 0);
    assert.equal(printedDateStatus("USE_BY", "2026-12-12", "2026-12-12T00:30:00Z", "America/Los_Angeles").days, 1);
  });

  it("uses calendar-day windows across DST and refreshes at the next local midnight", () => {
    const spring = expiryDates("2026-03-29T00:30:00Z", zone);
    assert.equal(spring.today.toISOString(), "2026-03-29T00:00:00.000Z");
    assert.equal(spring.threeDays.toISOString(), "2026-04-01T00:00:00.000Z");
    assert.equal(spring.week.toISOString(), "2026-04-05T00:00:00.000Z");
    assert.equal(spring.month.toISOString(), "2026-04-29T00:00:00.000Z");
    assert.equal(expiryDates("2027-01-31T12:00:00Z", zone).month.toISOString(), "2027-02-28T00:00:00.000Z");
    assert.equal(spring.refreshAt, "2026-03-29T23:00:00Z");
    assert.equal(expiryDates("2026-10-25T00:30:00Z", zone).refreshAt, "2026-10-26T00:00:00Z");
    assert.equal(expiryDates("2026-12-12T00:30:00Z", "America/Los_Angeles").today.toISOString(), "2026-12-11T00:00:00.000Z");
  });

  it("includes today in the upcoming windows and retains separate overdue categories", () => {
    const dates = expiryDates(asOf, zone);
    const three = expiryViewWhere("three-days", dates).printedExpiryDate;
    const month = expiryViewWhere("month", dates).printedExpiryDate;
    assert.deepEqual(three, { gte: new Date("2026-12-11T00:00:00Z"), lte: new Date("2026-12-14T00:00:00Z") });
    assert.deepEqual(expiryViewWhere("week", dates).printedExpiryDate, { gte: new Date("2026-12-11T00:00:00Z"), lte: new Date("2026-12-18T00:00:00Z") });
    assert.deepEqual(month, { gte: new Date("2026-12-11T00:00:00Z"), lte: new Date("2027-01-11T00:00:00Z") });
    assert.equal(expiryViewWhere("expired", dates).dateType, "USE_BY");
    assert.equal(expiryViewWhere("review", dates).dateType, "BEST_BEFORE");
    assert.equal(JSON.stringify(expiryViewWhere("unknown", dates)).includes("NOT_APPLICABLE"), false);
  });
});

describe("expiry search and navigation", () => {
  it("bounds search input and safely defaults invalid filters and page numbers", () => {
    assert.deepEqual(expirySearch({ q: "  apple juice  ", view: "expired", dateType: "use-by", page: "2" }), { q: "apple juice", view: "expired", dateType: "use-by", page: 2 });
    assert.deepEqual(expirySearch({ view: "anything", dateType: "anything", page: "-3" }), { q: "", view: "all", dateType: "all", page: 1 });
    for (const page of ["0", "Infinity", "1e4", "2.5", "1000000"]) assert.equal(expirySearch({ page }).page, 1);
    assert.equal(expirySearch({ q: "x".repeat(200) }).q.length, 150);
    assert.equal(expirySearch({ view: ["today", "expired"] }).view, "today");
  });

  it("preserves filters and encodes search text while resetting pagination on view changes", () => {
    const search = expirySearch({ q: "apples & pears", view: "today", dateType: "best-before", page: "3" });
    const url = new URL(expiryHref(search, { view: "month" }), "https://worth.example");
    assert.equal(url.searchParams.get("q"), "apples & pears");
    assert.equal(url.searchParams.get("dateType"), "best-before");
    assert.equal(url.searchParams.get("view"), "month");
    assert.equal(url.searchParams.has("page"), false);
    assert.equal(new URL(expiryHref(search, { page: 4 }), url).searchParams.get("page"), "4");
    assert.equal(expiryHref(expirySearch({})), "/expiry-management");
  });
});
