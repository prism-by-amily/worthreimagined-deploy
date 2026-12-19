import assert from "node:assert/strict";
import { test } from "node:test";
import { CHECK_SELECTION_LIMIT, selectIngredientPage, toggleIngredient } from "@/lib/stock/ingredient-selection";
import type { ProductOption } from "@/lib/stock/views";

const catalogue: ProductOption[] = Array.from({ length: 300 }, (_, index) => ({ id: String(index), name: `Ingredient ${index}`, categoryId: null, frequencyHours: 24, lastCheck: null }));

test("selections survive changing catalogue pages without duplicates", () => {
  let selected = toggleIngredient([], catalogue[0]);
  selected = toggleIngredient(selected, catalogue[120]);
  selected = toggleIngredient(selected, catalogue[299]);
  assert.deepEqual(selected.map(item => item.id), ["0", "120", "299"]);
  selected = selectIngredientPage(selected, catalogue.slice(0, 10));
  assert.equal(selected.length, 12);
  assert.equal(new Set(selected.map(item => item.id)).size, 12);
  selected = toggleIngredient(selected, catalogue[120]);
  assert(!selected.some(item => item.id === "120"));
  assert(selected.some(item => item.id === "299"));
});

test("bulk selection respects available slots and permits removal at the limit", () => {
  const first = catalogue.slice(0, 48);
  const full = selectIngredientPage(first, catalogue.slice(100, 150));
  assert.equal(full.length, CHECK_SELECTION_LIMIT);
  assert.deepEqual(full.slice(-2).map(item => item.id), ["100", "101"]);
  assert.deepEqual(selectIngredientPage(full, catalogue.slice(200, 250)), full);
  assert.deepEqual(toggleIngredient(full, catalogue[299]), full);
  assert.equal(toggleIngredient(full, catalogue[0]).length, 49);
});
