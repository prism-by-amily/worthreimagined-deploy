import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseActionInput, validateActionPlan, type ActionInput, type ActionView } from "@/lib/expiry/actions";

const now = "2026-12-11T12:00:00Z";
const stock = { dateType: "USE_BY" as const, printedDate: "2026-12-12", printedDeadlineAt: "2026-12-13T00:00:00Z", remaining: "10000", eligible: "8000", unit: "ML", timeZone: "Europe/London" };
const input: ActionInput = { expectedLocationId: "22222222-2222-4222-8222-222222222222", expectedRevision: 0, requestKey: "11111111-1111-4111-8111-111111111111", kind: "REDISTRIBUTE", status: "PLANNED", quantity: "1000", dueAt: "2026-12-12T16:00:00Z", notes: "Manager will arrange a collection." };
const previous: ActionView = { id: input.requestKey, kind: input.kind, status: "PLANNED", quantity: input.quantity, dueAt: input.dueAt, notes: input.notes, revision: 1, updatedAt: now };

describe("manager expiry action validation", () => {
  it("normalises quantities and refuses client authority fields and malformed inputs", () => {
    assert.equal(parseActionInput({ ...input, quantity: "01.500000", notes: "  Arrange collection.  " }).quantity, "1.5");
    for (const quantity of ["0", "-1", "NaN", "Infinity", "1e3", "1.0000001"]) assert.throws(() => parseActionInput({ ...input, quantity }));
    for (const extra of [{ createdBy: "someone" }, { organisationId: input.requestKey }, { unit: "KG" }]) assert.throws(() => parseActionInput({ ...input, ...extra }), /Unexpected/);
    assert.throws(() => parseActionInput({ ...input, dueAt: "not a date" }));
    assert.throws(() => parseActionInput({ ...input, kind: "PUBLISH" }));
  });
  it("limits rescue plans to accepted stock and reviews to recorded remaining stock", () => {
    assert.doesNotThrow(() => validateActionPlan(input, stock, now, null));
    assert.throws(() => validateActionPlan({ ...input, quantity: "9000" }, stock, now, null), /accepted/);
    assert.doesNotThrow(() => validateActionPlan({ ...input, kind: "REVIEW", quantity: "9000" }, stock, now, null));
    assert.throws(() => validateActionPlan({ ...input, kind: "DISPOSE", quantity: "10001" }, stock, now, null), /remaining/);
    assert.throws(() => validateActionPlan({ ...input, quantity: "1.5" }, { ...stock, unit: "EACH" }, now, null), /whole/);
  });
  it("blocks expired, unknown and past-best-before stock from rescue plans", () => {
    const expired = { ...stock, printedDate: "2026-12-10", printedDeadlineAt: "2026-12-11T00:00:00Z" };
    assert.throws(() => validateActionPlan(input, expired, now, null), /disposal/);
    assert.doesNotThrow(() => validateActionPlan({ ...input, kind: "DISPOSE" }, expired, now, null));
    assert.throws(() => validateActionPlan(input, { ...stock, dateType: "UNKNOWN", printedDate: null }, now, null), /review/);
    assert.throws(() => validateActionPlan(input, { ...expired, dateType: "BEST_BEFORE" }, now, null), /review/);
    assert.doesNotThrow(() => validateActionPlan({ ...input, kind: "REVIEW" }, { ...expired, dateType: "BEST_BEFORE" }, now, null));
  });
  it("requires action before the printed cutoff and uses instant comparisons", () => {
    assert.throws(() => validateActionPlan({ ...input, dueAt: stock.printedDeadlineAt }, stock, now, null), /printed date/);
    assert.doesNotThrow(() => validateActionPlan({ ...input, dueAt: "2026-12-13T00:59:00+01:00" }, stock, now, null));
    assert.throws(() => validateActionPlan({ ...input, dueAt: now }, stock, now, null), /future/);
  });
  it("rejects stale plans but allows reporting an unchanged plan's outcome after its due date", () => {
    assert.throws(() => validateActionPlan(input, stock, now, previous), /changed/);
    assert.throws(() => validateActionPlan({ ...input, status: "COMPLETED" }, stock, now, null), /planned action first/);
    const completion = { ...input, expectedRevision: 1, status: "COMPLETED" as const };
    assert.doesNotThrow(() => validateActionPlan(completion, { ...stock, remaining: "0", eligible: "0" }, "2026-12-14T12:00:00Z", previous));
    assert.throws(() => validateActionPlan({ ...completion, quantity: "2" }, stock, now, previous), /existing action/);
    assert.throws(() => validateActionPlan(completion, stock, now, { ...previous, status: "CANCELLED" }), /new plan/);
  });
});
