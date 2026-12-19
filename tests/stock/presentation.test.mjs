import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { stockOutlook } from "../../src/lib/stock/outlook.ts";
import { Decimal } from "../../src/lib/inventory/quantities.ts";
import { sampleKitchen, sampleSurplus } from "../../src/lib/stock/sample-kitchen.ts";

// Render the actual card in Node; only CSS-module names need a stand-in.
registerHooks({
  resolve(specifier, context, next) { return next(specifier === "next/link" ? "next/link.js" : specifier, context); },
  load(url, context, next) {
    if (url.endsWith(".css")) return { format: "module", source: "export default new Proxy({}, { get: (_, key) => String(key) });", shortCircuit: true };
    if (url.endsWith(".tsx")) {
      const compiled = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), { reportDiagnostics: true, compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } });
      const errors = compiled.diagnostics?.filter(diagnostic => diagnostic.category === ts.DiagnosticCategory.Error) ?? [];
      if (errors.length) throw new Error(`${url}: ${errors.map(error => ts.flattenDiagnosticMessageText(error.messageText, "\n")).join("\n")}`);
      return { format: "module", source: compiled.outputText, shortCircuit: true };
    }
    return next(url, context);
  },
});
const { IngredientConsumptionCard } = await import("../../src/components/stock/ingredient-consumption-card.tsx");
const { SampleKitchen } = await import("../../src/components/stock/sample-kitchen.tsx");
const observation = (id, at, closing, used, baseline = false, start = "2026-12-18T12:00:00Z") => ({
  id, productId: "rice", product: { name: "Basmati rice" }, reconciliationId: id,
  startAt: start, endAt: at, openingQuantity: used === null ? null : String(Number(closing) + Number(used)), closingQuantity: closing,
  incomingQuantity: "0", nonConsumptionQuantity: "0", wastageQuantity: "0", directlyRecordedQuantity: "0",
  estimatedConsumptionQuantity: used, totalConsumptionQuantity: used, unit: "G", durationSeconds: 73,
  averageDailyConsumption: "2367123.287671", dataQuality: baseline ? "BASELINE" : "ESTIMATED", qualityFlags: [], stockout: closing === "0",
});
const batch = (quantity, deadline = null, code = "RICE-01") => ({ code, quantity: new Decimal(quantity), deadline: deadline && Date.parse(deadline), kind: deadline ? "use_by" : "none", arrivedAt: 0 });
function render(items, lots = [batch(items[0].closingQuantity)], held = "0") {
  const outlook = stockOutlook(items.map(row => ({ ...row, startAt: new Date(row.startAt), endAt: new Date(row.endAt) })), { lots, held: new Decimal(held), recordedUse: new Decimal(0) }, new Date("2026-12-18T18:30:00Z"), "Europe/London");
  return renderToStaticMarkup(createElement(IngredientConsumptionCard, { ingredient: { productId: "rice", name: "Basmati rice", unit: "G", items, outlook, surplus: null }, timeZone: "Europe/London" }));
}
test("zero stock is a clear alert and every actual count has its own dated graph point", () => {
  const html = render([
    observation("empty", "2026-12-18T18:27:00Z", "0", "3000", false, "2026-12-18T17:00:00Z"),
    observation("second", "2026-12-18T17:00:00Z", "3000", "2000"),
    observation("first", "2026-12-18T12:00:00Z", "5000", null, true),
  ]);
  assert.match(html, /role="status"/); assert.match(html, /No stock left/); assert.match(html, /Out of stock/);
  assert.match(html, /Consumption since previous check/); assert.match(html, /3 kg · estimated/);
  assert.match(html, /Stock left after each check/);
  assert.equal((html.match(/aria-label="Stock check /g) ?? []).length, 3);
  assert.match(html, /dateTime="2026-12-18T18:27:00Z"/i); assert.match(html, /18:27:00/);
  assert.match(html, /17:00:00/); assert.match(html, /12:00:00/);
  assert(html.indexOf('dateTime="2026-12-18T12:00:00Z"') < html.indexOf('dateTime="2026-12-18T18:27:00Z"'));
  assert.doesNotMatch(html, /14 Dec|Weekly estimates|2,367/);
});
test("a new nonzero count updates the headline, consumption and final graph point", () => {
  const html = render([observation("new-count", "2026-12-18T18:29:00Z", "1000", "2000")]);
  assert.match(html, /1 kg/); assert.match(html, /2 kg · estimated/); assert.match(html, /18:29:00/);
  assert.doesNotMatch(html, /No stock left|Weekly estimates/);
});
test("the third usable check displays a predicted balance and early estimate label", () => {
  const first = observation("first", "2026-12-18T12:00:00Z", "5000", null, true);
  const second = observation("second", "2026-12-18T15:00:00Z", "4000", "1000");
  const third = observation("third", "2026-12-18T18:00:00Z", "3000", "1000", false, "2026-12-18T15:00:00Z");
  const before = render([second, first]);
  assert.match(before, /prediction starts after 3 approved checks/);
  const after = render([third, second, first]);
  assert.match(after, /Early estimate/); assert.match(after, /Based on 3 checks over 6 hours/);
  assert.match(after, /expected left/);
  assert.equal((after.match(/role="tab"/g) ?? []).length,3);
  for(const label of ["Early estimate","Weekly","Monthly"]) assert.match(after,new RegExp(`>${label}</button>`));
  assert.equal((after.match(/aria-selected="true"/g) ?? []).length,1);
  assert.match(after,/role="tabpanel"/);assert.match(after,/By tonight/);
  assert.doesNotMatch(after,/predictionMetrics/);
  assert.match(after,/aria-label="Basmati rice predicted balance graph"/);
  assert.match(after,/<path/);assert.match(after,/aria-label="Basmati rice forecast date"/);
  assert.match(after,/type="range"/);assert.doesNotMatch(after,/Projected empty/);
  assert.match(after,/Hover or slide to explore/);
  assert.doesNotMatch(after,/NaN|Infinity/);
  assert.doesNotMatch(after, /Building trend|at least a week|0 observed days/);
});
test("a depletion forecast plots zero stock and provides an exact run-out shortcut", () => {
  const html = render([
    observation("third", "2026-12-18T18:00:00Z", "500", "3500", false, "2026-12-18T15:00:00Z"),
    observation("second", "2026-12-18T15:00:00Z", "4000", "1000"),
    observation("first", "2026-12-18T12:00:00Z", "5000", null, true),
  ]);
  assert.match(html,/possible shortage/);assert.match(html,/Projected empty/);
  assert.match(html,/runwayEmptyArea/);assert.match(html,/runwayEmptyLine/);
  assert.match(html,/aria-valuetext="18 Dec, 18:30: 0.5 kg left"/);
  assert.match(html,/type="range"/);assert.match(html,/Explore →/);
  assert.doesNotMatch(html,/NaN|Infinity/);
});
test("likely and past expiry warnings name the batch, the last usable day and a way to act", () => {
  const items = [
    observation("third", "2026-12-18T18:00:00Z", "9000", "1000", false, "2026-12-18T15:00:00Z"),
    observation("second", "2026-12-18T15:00:00Z", "10000", "8000", false, "2026-12-16T15:00:00Z"),
    observation("first", "2026-12-16T15:00:00Z", "18000", null, true, "2026-12-16T15:00:00Z"),
  ];
  const html = render(items, [batch("2000", "2026-12-18T00:00:00Z", "OLD"), batch("30000", "2026-12-20T00:00:00Z", "NEXT")], "500");
  assert.match(html, /STOCK NOW/); assert.match(html, /Past its use-by/); assert.match(html, /use-by was Thu,? 17 Dec/);
  assert.match(html, /Likely to expire unused/); assert.match(html, /Sat,? 19 Dec/); assert.match(html, /Batch NEXT/);
  assert.match(html, /href="\/expiry-management\?q=Basmati%20rice"/); assert.match(html, /500 g is on hold/);
  assert.match(html, /last counted 9 kg/); assert.doesNotMatch(html, /NaN|Infinity/);
  assert.doesNotMatch(render(items, [batch("9000")]), /Plan an action|on hold/);
});

test("only a proven safe amount can start a plan, and the sample kitchen links to no real stock", () => {
  const kitchen = JSON.parse(JSON.stringify(sampleKitchen(new Date("2026-12-18T15:00:00Z"), "Europe/London")));
  const card = (index, sample) => renderToStaticMarkup(createElement(IngredientConsumptionCard, { ingredient: kitchen[index], timeZone: "Europe/London", sample }));
  const chicken = card(0);
  assert.match(chicken, /6.75 kg safe to give away/); assert.match(chicken, /held in \d+ of \d+ past tests/);
  assert.match(chicken, /href="\/expiry-management\?q=SAMPLE-CHICKEN-1&amp;give=6750"/);
  const milk = card(2); assert.match(milk, /don’t rely on it yet/); assert.doesNotMatch(milk, /give=/);
  assert.match(card(3), /still learning\. It has 9 of the 14 days/);
  for (const index of kitchen.keys()) assert.doesNotMatch(card(index, true), /expiry-management/);
  const page = renderToStaticMarkup(createElement(SampleKitchen, { ingredients: kitchen, asOf: "2026-12-18T15:00:00Z", timeZone: "Europe/London" }));
  assert.match(page, /Sample data/); assert.match(page, /<strong>8<\/strong><span>All ingredients/); assert.match(page, /1–8 of 8/);
  for (const { name } of kitchen) assert(page.includes(`<strong>${name}</strong>`), name);
  // Details stay closed until someone opens an ingredient.
  assert.doesNotMatch(page, /safe to give away<\/strong>/);
});

test("the surplus page explains each amount and offers a plan only where one is allowed", async () => {
  const { SurplusBoard } = await import("../../src/components/stock/surplus-board.tsx");
  const { SurplusDetails } = await import("../../src/components/stock/surplus-details.tsx");
  const view = JSON.parse(JSON.stringify(sampleSurplus(new Date("2026-12-18T15:00:00Z"), "Europe/London"))), timeZone = "Europe/London";
  const access = { locationId: "kitchen", canManage: true }, find = name => view.items.find(item => item.name === name);
  const board = renderToStaticMarkup(createElement(SurplusBoard, { view, categories: [], timeZone, access, onSaved() {} }));
  for (const text of ["3 ingredients have food to spare", "How busy will you be?", "50% busier", "What stands out", "Plan Greek yoghurt first", "1.96 kg is spare, with a use-by of", "safe, over 2 batches", "Safe to give away", "Still learning", "1 batch has no cost"]) assert(board.includes(text), text);
  assert.equal((board.match(/type="radio"/g) ?? []).length, 4); assert.doesNotMatch(board, /quieter|NaN|Infinity|undefined/);
  const details = (item, level = 0, who = access) => renderToStaticMarkup(createElement(SurplusDetails, { item, category: "Meat", level, onLevel() {}, asOf: view.asOf, timeZone, access: who, onSaved() {} }));
  const chicken = details(find("Chicken thighs"));
  assert.match(chicken, /<strong>6.75 kg<\/strong> safe to give away/); assert.match(chicken, /Kept back for busy days/); assert.match(chicken, /of 48<\/strong> times/);
  assert.match(chicken, /type="range"[^>]*max="6750"/); assert.match(chicken, /Plan to give away 6.75 kg/); assert.match(chicken, /Check the food/);
  // A busier setting lowers the most someone can choose.
  const most = html => Number(html.match(/type="range"[^>]*max="(\d+)"/)[1]); assert(most(details(find("Chicken thighs"), 2)) < 6750);
  assert.doesNotMatch(details(find("Chicken thighs"), 0, { locationId: "kitchen", canManage: false }), /<form/);
  const milk = details(find("Whole milk")); assert.match(milk, /None<\/strong> to give away yet/); assert.match(milk, /past counts are a poor guide/); assert.doesNotMatch(milk, /<form/);
  assert.match(details(find("Baby spinach")), /Start a stock check/); assert.match(details(find("Cherry tomatoes")), /9 of 14 days counted/);
  const planned = { ...find("Chicken thighs") }; planned.batches = [{ ...planned.batches[0], id: "b", plan: { kind: "REDISTRIBUTE", status: "PLANNED", quantity: "3000", revision: 1 } }];
  const open = details(planned); assert.match(open, /3 kg<\/strong> of this batch is planned for redistribution\./); assert.doesNotMatch(open, /more than is spare/); assert.match(details(planned, 3), /more than is spare if you’re 50% busier/); assert.match(open, /href="\/redistribution"/); assert.doesNotMatch(open, /<form/);
});

const { StockCountEntry } = await import("../../src/components/stock/stock-count-entry.tsx");
function renderCount(extra = {}, value = "", disabled = false, reason = null) {
  return renderToStaticMarkup(createElement(StockCountEntry, {
    item: { id: "row", batchId: "batch", containerId: null, container: null, bucket: "AVAILABLE", unit: "G", expectedQuantity: "5000", actualQuantity: null,
      recordedWastage: "0", effectiveDeadlineAt: null, storageLocationId: null,
      batch: { productId: "rice", internalCode: "RICE-01", manufacturerBatchNumber: null, product: { name: "Rice", categoryId: null } }, ...extra },
    value, reason, disabled, timeZone: "Europe/London", onChange() {}, onReason() {},
  }));
}
test("quick counts show uncounted stock, human units and explicit fraction quantities", () => {
  const html = renderCount();
  for (const text of ["Same as recorded", "Empty", "Not checked", "¼", "½", "¾", "1.25 kg", "2.5 kg", "3.75 kg", "Of the recorded 5 kg", "visual estimate"]) assert(html.includes(text), text);
  assert.match(html, /value="KG" selected/);
  assert.doesNotMatch(html, /aria-pressed="true"/);
  assert.match(renderCount({}, "0"), /Count entered ✓/);
  assert.match(renderCount({}, "0"), /aria-pressed="true"/);
  assert.match(renderCount({}, "invalid"), /aria-invalid="true"/);
  assert.match(renderCount({}, "1250", true), /fieldset disabled/);
});
test("a partly used container shows only fractions it can still hold, and a capacity error", () => {
  const extra = { expectedQuantity: "700", containerId: "container", container: { serial: "PACK-01", initialQuantity: "1000" } };
  const html = renderCount(extra);
  assert.match(html, /Of one full container \(1 kg\)/);
  assert.match(html, /¼ left, 250 g/); assert.doesNotMatch(html, />Full</); assert.match(renderCount({ ...extra, expectedQuantity: extra.container.initialQuantity }), />Full</);
  assert.match(html, /PACK-01/);
  assert.match(renderCount(extra, "1001"), /Maximum 1 kg/);
  assert.doesNotMatch(renderCount({ unit: "EACH", expectedQuantity: "12" }), /¼|½|¾|visual estimate/);
});

test("a carton recorded at 750 ml cannot quietly go back to 1 litre", () => {
  const carton = { unit: "ML", expectedQuantity: "750", containerId: "oat", container: { serial: "OAT-01", initialQuantity: "1000" } };
  assert.doesNotMatch(renderCount(carton), /Full<|more than recorded/); assert.doesNotMatch(renderCount(carton, "500"), /more than recorded/);
  const html = renderCount(carton, "1000");
  assert.match(html, /250 ml more than recorded/); assert.match(html, /Needs a reason/); assert.match(html, /Add stock/); assert.doesNotMatch(html, /Count entered ✓|quickCountDone/);
  assert.match(renderCount(carton, "1000", false, "RECORD_WRONG"), /Count entered ✓/);
});

const { CountToday } = await import("../../src/components/stock/count-today.tsx");
test("today's counts are split by area, say why, and never hide the remainder", () => {
  const row = (index, extra = {}) => ({ productId: String(index), name: `Food ${index}`, reason: "routine", at: null, lastCheck: "2026-12-17T10:00:00Z", alsoIn: [], batches: 1, rows: 2, ...extra });
  const fridge = [row("a", { reason: "waste", at: "2026-12-22T00:00:00Z" }), row("b", { reason: "runout", at: "2026-12-20T09:00:00Z", alsoIn: ["Freezer"] }), ...Array.from({ length: 70 }, (_, index) => row(index))];
  const plan = { asOf: "2026-12-19T12:00:00Z", due: 73, urgent: 2, inProgress: 4, countedToday: 23, tomorrow: 81, areas: [{ id: "f", name: "Walk-in fridge", urgent: 2, items: fridge }, { id: null, name: "No storage area", urgent: 0, items: [row("z", { reason: "new", lastCheck: null })] }] };
  const render = (extra = {}, canWrite = true) => renderToStaticMarkup(createElement(CountToday, { plan: { ...plan, ...extra }, timeZone: "Europe/London", canWrite, busy: false, onStart() {} }));
  const html = render();
  for (const text of ["73 items left to count, 2 urgent", "23 of 100 done", "Count first 50", "May be left over on Mon 21 Dec", "May run out tomorrow", "Also in Freezer", "Never counted", "Food 69", "4 items already in unfinished checks", "Tomorrow: 81 items"]) assert(html.replace("Mon, 21", "Mon 21").includes(text), text);
  assert.doesNotMatch(render({}, false), /<button/);
  assert.match(render({ due: 0, inProgress: 0, areas: [] }), /All done for today/);
  assert.equal(render({ due: 0, inProgress: 0, countedToday: 0, tomorrow: 0, areas: [] }), "");
});

const { IngredientPicker } = await import("../../src/components/stock/ingredient-picker.tsx");
test("large catalogues render a bounded list with full-catalogue controls and page navigation", () => {
  const initial = { products: Array.from({ length: 50 }, (_, index) => ({ id: String(index), name: `Ingredient ${index}`, categoryId: "dry", frequencyHours: 24, lastCheck: index ? "2026-12-18T10:00:00Z" : null })),
    categories: [{ id: "dry", name: "Dry goods" }], summary: { all: 360 }, total: 360, page: 1,
    asOf: "2026-12-18T12:00:00Z", timeZone: "Europe/London", storage: [], canWrite: true, canManage: true, locationId: "kitchen" };
  const html = renderToStaticMarkup(createElement(IngredientPicker, { initial, busy: false, onStart() {} }));
  assert.match(html, /360 ingredients/); assert.match(html, /Search ingredients/); assert.match(html, /Ingredient category/);
  assert.match(html, /Dry goods/); assert.match(html, /Never checked/);
  assert.match(html, /Selected/); assert.match(html, /Select this page/); assert.match(html, /1–50 of 360/);
  assert.match(html, /Page 1 of 8/); assert.match(html, /selections stay across pages/);
  assert.equal((html.match(/aria-label="Select Ingredient /g) ?? []).length, 50);
  assert.match(html, /aria-label="Previous ingredient page" disabled/);
  assert.match(html, /disabled="">Start check/);
  assert.doesNotMatch(html, /Search<\/button>/);
});
