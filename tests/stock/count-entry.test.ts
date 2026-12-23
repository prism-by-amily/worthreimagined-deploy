import assert from "node:assert/strict";
import { test } from "node:test";
import { confirmEmptyCounts, convertCount, countFractions, defaultCountUnit, isIncrease, validPhysicalCount } from "@/lib/stock/count-entry";
import type { CountItem } from "@/lib/stock/views";

const item = (id: string, expectedQuantity: string | null = "5000", extra: Partial<CountItem> = {}): CountItem => ({
  id, expectedQuantity, recordedEmpty: expectedQuantity !== null && Number(expectedQuantity) === 0, unit: "G", container: null, containerId: null, batchId: id, bucket: "AVAILABLE", actualQuantity: null,
  recordedWastage: "0", storageLocationId: null, effectiveDeadlineAt: null,
  batch: { productId: "rice", internalCode: "RICE-01", manufacturerBatchNumber: null, storageLocationId: null, quarantineStorageLocationId: null, product: { name: "Rice", categoryId: null } }, ...extra,
});

test("bulk fractions use the recorded balance; container fractions use full capacity", () => {
  assert.deepEqual(countFractions(item("bulk")).map(x => x.quantity), ["1250", "2500", "3750"]);
  const partial = item("pack", "700", { container: { serial: "PACK-01", initialQuantity: "1000" } });
  assert.deepEqual(countFractions({ ...partial, expectedQuantity: "1000" }).map(x => x.quantity), ["250", "500", "750", "1000"]);
  // An opened carton holding 750 is never offered as full again.
  assert.deepEqual(countFractions({ ...partial, expectedQuantity: "750" }).map(x => x.quantity), ["250", "500", "750"]);
  assert.deepEqual(countFractions(partial).map(x => x.quantity), ["250", "500"]);
  assert.equal(defaultCountUnit(partial), "KG");
  assert.equal(validPhysicalCount("1000.000001", partial), false);
  assert.equal(validPhysicalCount("1000", partial), true);
});

test("a count above the recorded amount is an increase; unfinished input is not", () => {
  const carton = item("oat", "750", { unit: "ML", container: { serial: "OAT-01", initialQuantity: "1000" } });
  assert.equal(isIncrease("1000", carton), true); assert.equal(isIncrease("750.000001", carton), true);
  for (const value of ["750", "750.0", "0", "", undefined, "abc", "1001"]) assert.equal(isIncrease(value, carton), false, String(value));
});

test("display-unit conversions preserve quantities and base-unit precision", () => {
  assert.equal(convertCount("1.25", "G", "KG", true), "1250");
  assert.equal(convertCount("1250", "G", "KG", false), "1.25");
  assert.equal(convertCount("0.000000001", "ML", "L", true), "0.000001");
  assert.equal(validPhysicalCount(convertCount("0.0000000001", "ML", "L", true), item("liquid", "1000", { unit: "ML" })), false);
  for (const unit of ["G", "ML", "EACH"]) for (const value of ["0", "1", "1234.567891"]) {
    const display = unit === "G" ? "KG" : unit === "ML" ? "L" : "EACH";
    assert.equal(convertCount(convertCount(value, unit, display, false), unit, display, true), value);
  }
});

test("incomplete, negative and invalid counts cannot enable submission", () => {
  const row = item("rice");
  for (const value of [undefined, "", ".", "-1", "1e3", "NaN", "1.1234567", "100000000000000"]) assert.equal(validPhysicalCount(value, row), false, String(value));
  assert.equal(validPhysicalCount("0", row), true);
  assert.equal(validPhysicalCount("0.000001", row), true);
  const pieces = item("pieces", "10", { unit: "EACH" });
  assert.equal(validPhysicalCount("2.5", pieces), false);
  assert.equal(validPhysicalCount("2", pieces), true);
  assert.deepEqual(countFractions(pieces), []);
  assert.deepEqual(countFractions(item("empty", "0")), []);
  assert.deepEqual(countFractions(item("tiny", "0.000001")), []);
});

test("confirm empty only fills unchecked zero rows within the selected scope", () => {
  const counts = { empty: "", found: "125", active: "", hidden: "" };
  const result = confirmEmptyCounts([item("empty", "0"), item("found", "0"), item("active")], counts);
  assert.deepEqual(result, { empty: "0", found: "125", active: "", hidden: "" });
  assert.equal(counts.empty, "");
  assert.deepEqual(confirmEmptyCounts([item("empty", "0")], result), result);
});

test("blind counts give staff no hint of the recorded amount", () => {
  const loose = item("blind-bulk", null);
  assert.deepEqual(countFractions(loose), []);
  assert.equal(defaultCountUnit(loose), "KG");
  assert.equal(isIncrease("999999", loose), false);
  assert.equal(validPhysicalCount("12.5", loose), true);
  // Every fraction of a container is offered, so a missing "Full" can't reveal an opened one.
  const carton = item("blind-pack", null, { unit: "ML", container: { serial: "OAT-02", initialQuantity: "1000" } });
  assert.deepEqual(countFractions(carton).map(x => x.label), ["¼", "½", "¾", "Full"]);
  assert.equal(validPhysicalCount("1000.5", carton), false);
});

test("confirm empty follows the server's empty flag, including in blind counts", () => {
  const rows = [item("used", null, { recordedEmpty: true }), item("open", null)];
  assert.deepEqual(confirmEmptyCounts(rows, {}), { used: "0" });
});
