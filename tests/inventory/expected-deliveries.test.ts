import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkExpectedTime, dueWords, expectedInputs, parseExpectedUpdate, parseNewExpected, suggestedExpected } from "@/lib/suppliers/expected";
import { fileMismatches } from "@/lib/suppliers/suppliers";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`, london = "Europe/London";
const due = (n: number, expectedAt: string) => ({ id: id(n), supplierId: id(9), supplier: "Strood", expectedAt, revision: 1 });

describe("expected deliveries", () => {
  it("needs a supplier and an exact time, and keeps only known fields", () => {
    const plan = { expectedLocationId: id(1), requestKey: id(2), supplierId: id(3), expectedAt: "2027-06-01T10:00:00+01:00" };
    assert.deepEqual(parseNewExpected(plan), { ...plan, expectedAt: "2027-06-01T09:00:00.000Z" });
    for (const wrong of [{ expectedAt: "" }, { expectedAt: "2027-06-01T10:00" }, { expectedAt: "tomorrow" }, { supplierId: "" }, { status: "ARRIVED" }]) assert.throws(() => parseNewExpected({ ...plan, ...wrong }));
  });
  it("only an edit takes a supplier and time", () => {
    const base = { expectedLocationId: id(1), expectedRevision: 2 };
    assert.deepEqual(parseExpectedUpdate({ ...base, action: "ARRIVED", supplierId: id(3) }), { ...base, action: "ARRIVED" });
    assert.throws(() => parseExpectedUpdate({ ...base, action: "EDIT" })); assert.throws(() => parseExpectedUpdate({ ...base, action: "DELETE" })); assert.throws(() => parseExpectedUpdate({ ...base, expectedRevision: 0, action: "CANCEL" }));
  });
  it("refuses a time that has passed or a mistyped year, with a little room for clocks", () => {
    const now = new Date("2026-12-24T10:00:00Z");
    checkExpectedTime("2026-12-24T09:57:00Z", now); checkExpectedTime("2027-12-24T10:00:00Z", now);
    assert.throws(() => checkExpectedTime("2026-12-24T09:50:00Z", now), /already passed/); assert.throws(() => checkExpectedTime("2036-12-24T10:00:00Z", now), /next year/);
  });
  it("names days as the restaurant sees them, across midnight and the clock change", () => {
    const now = "2027-06-01T22:30:00Z";
    assert.deepEqual(dueWords("2027-06-01T23:15:00Z", london, now), { text: "Tomorrow, 00:15", late: false });
    assert.deepEqual(dueWords("2027-06-01T07:00:00Z", london, now), { text: "Today, 08:00", late: true });
    assert.deepEqual(dueWords("2027-05-31T07:00:00Z", london, now), { text: "Yesterday, 08:00", late: true });
    assert.equal(dueWords("2027-11-02T08:00:00Z", london, now).text, "Tue 2 Nov, 08:00");
    assert.match(dueWords("2028-01-04T08:00:00Z", london, now).text, /^Tue,? 4 Jan 2028, 08:00$/);
    assert.deepEqual(expectedInputs("2027-06-01T23:15:00Z", london), { date: "2027-06-02", time: "00:15" });
  });
  it("suggests a delivery only when one was due the day the food was received", () => {
    const today = due(1, "2026-12-24T07:00:00Z"), tomorrow = due(2, "2026-12-25T07:00:00Z");
    assert.equal(suggestedExpected([today, tomorrow], "2026-12-24", london)?.id, today.id);
    assert.equal(suggestedExpected([tomorrow], "2026-12-24", london), null);
    assert.equal(suggestedExpected([today, due(3, "2026-12-24T15:00:00Z")], "2026-12-24", london), null);
  });
});

describe("a supplier's file against the supplier chosen", () => {
  const strood = { name: "Strood", accountReference: "6776567" };
  it("stays quiet when the file agrees or says nothing", () => {
    assert.deepEqual(fileMismatches(strood, { names: ["STROOD Ltd."], accounts: [" 6776567 "] }), []);
    assert.deepEqual(fileMismatches(strood, { names: [], accounts: [] }), []);
    assert.deepEqual(fileMismatches({ ...strood, accountReference: null }, { names: [], accounts: ["1"] }), [], "an unknown account number can't disagree");
  });
  it("points out another name or account number", () => {
    assert.match(fileMismatches(strood, { names: ["Sample Wholesale Foods"], accounts: [] })[0], /“Sample Wholesale Foods”, but you chose Strood/);
    assert.match(fileMismatches(strood, { names: ["Strood"], accounts: ["999"] })[0], /999, but Strood’s is 6776567/);
  });
});
