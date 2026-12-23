import { InventoryError } from "@/lib/inventory/errors";
import { choice, object, text, uuid } from "@/lib/inventory/validation";

/** The 14 allergens UK food law names. `word` is how each reads inside a sentence. */
export const allergens = [
  { code: "CELERY", name: "Celery", word: "celery" },
  { code: "GLUTEN", name: "Cereals containing gluten", word: "gluten" },
  { code: "CRUSTACEANS", name: "Crustaceans", word: "crustaceans" },
  { code: "EGGS", name: "Eggs", word: "eggs" },
  { code: "FISH", name: "Fish", word: "fish" },
  { code: "LUPIN", name: "Lupin", word: "lupin" },
  { code: "MILK", name: "Milk", word: "milk" },
  { code: "MOLLUSCS", name: "Molluscs", word: "molluscs" },
  { code: "MUSTARD", name: "Mustard", word: "mustard" },
  { code: "NUTS", name: "Tree nuts", word: "tree nuts" },
  { code: "PEANUTS", name: "Peanuts", word: "peanuts" },
  { code: "SESAME", name: "Sesame", word: "sesame" },
  { code: "SOYA", name: "Soya", word: "soya" },
  { code: "SULPHITES", name: "Sulphur dioxide and sulphites", word: "sulphites" },
] as const;
export type Allergen = typeof allergens[number]["code"];
const codes = allergens.map((item) => item.code);
const wordFor = new Map<string, string>(allergens.map((item) => [item.code, item.word]));
export const allergenWord = (code: string) => wordFor.get(code) ?? code.toLowerCase();

/** What one label says. `details` names the cereals and nuts, which UK labels must do. */
export type AllergenLabel = { contains: Allergen[]; mayContain: Allergen[]; details: string | null };
/** UK labels name the cereal and the nut, so "gluten" or "tree nuts" alone is not a full record. */
export const needsNaming = (contains: readonly Allergen[]) => contains.includes("GLUTEN") || contains.includes("NUTS");

/** For one line of plain text. An empty list is always said in words, never left blank. */
export function allergenText({ contains, mayContain, details }: AllergenLabel) {
  const list = (items: readonly Allergen[]) => items.map(allergenWord).join(", ");
  return [
    contains.length ? `Contains ${list(contains)}.` : "None of the 14 allergens in the ingredients.",
    mayContain.length ? `May contain ${list(mayContain)}.` : "",
    details ? `Named on the label: ${details}.` : "",
  ].filter(Boolean).join(" ");
}

/** The stored codes, in label order. Anything unknown means the record can't be trusted. */
export function allergenLabel(row: { contains: string[]; mayContain: string[]; details: string | null }): AllergenLabel {
  if ([...row.contains, ...row.mayContain].some((code) => !wordFor.has(code))) throw new Error("Unknown allergen in a recorded check.");
  return { contains: codes.filter((code) => row.contains.includes(code)), mayContain: codes.filter((code) => row.mayContain.includes(code)), details: row.details };
}
const plain = (value: string | null) => (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
export function sameLabel(a: AllergenLabel, b: AllergenLabel) {
  return a.contains.join() === b.contains.join() && a.mayContain.join() === b.mayContain.join() && plain(a.details) === plain(b.details);
}

/**
 * CONFIRMED: this batch's own label was matched to a check that is still current.
 * LABEL: the product is checked, but this batch's label isn't.
 */
export type AllergenStatus = "CONFIRMED" | "LABEL" | "UNCHECKED" | "ON_HOLD";
export type BatchAllergens = { status: AllergenStatus; label: AllergenLabel | null; holdReason: string | null };
export function allergenStatus(current: { status: "VERIFIED" | "ON_HOLD"; detailsRevision: number } | null, batch: { checkId: string | null; detailsRevision: number } | null): AllergenStatus {
  if (!current) return "UNCHECKED";
  if (current.status === "ON_HOLD") return "ON_HOLD";
  return batch?.checkId && batch.detailsRevision === current.detailsRevision ? "CONFIRMED" : "LABEL";
}
export const allergenWarnings: Record<Exclude<AllergenStatus, "CONFIRMED">, string> = {
  UNCHECKED: "Allergens haven’t been checked",
  LABEL: "This batch’s label hasn’t been checked",
  ON_HOLD: "Allergens are on hold",
};
/** Why this batch can't be offered, or null when its allergens are confirmed. */
export function allergenBlock({ status }: Pick<BatchAllergens, "status">): string | null {
  if (status === "CONFIRMED") return null;
  if (status === "ON_HOLD") return "This product’s allergens are on hold. Check the label again before offering it.";
  return status === "LABEL" ? "Check this batch’s label against the product’s allergens before offering it." : "Check this product’s allergens before offering it.";
}

export type BatchMatch = { id: string; match: "CURRENT" | string | null };
export type AllergenInput = { expectedLocationId: string; expectedRevision: number; requestKey: string } & (
  | { action: "VERIFY"; label: AllergenLabel; evidence: string; batches: BatchMatch[] }
  | { action: "BATCHES"; batches: BatchMatch[] }
  | { action: "HOLD"; evidence: string }
);
export const MAX_ALLERGEN_BATCHES = 200;

function codeList(value: unknown, name: string): Allergen[] {
  if (!Array.isArray(value) || value.length > codes.length || new Set(value).size !== value.length) throw new InventoryError(422, `Check the ${name} list.`);
  const chosen = value.map((item) => choice(item, codes, "one of the 14 allergens"));
  return codes.filter((code) => chosen.includes(code));
}
function reason(value: unknown, name: string, message: string) {
  const found = text(value, name, 1000);
  if (!found || found.length < 3) throw new InventoryError(422, message, { evidence: message });
  return found;
}
function matches(value: unknown): BatchMatch[] {
  if (!Array.isArray(value) || value.length > MAX_ALLERGEN_BATCHES) throw new InventoryError(422, "Check the list of batches.");
  const rows = value.map((item) => {
    const row = object(item, ["id", "match"]);
    return { id: uuid(row.id, "batch"), match: row.match === null || row.match === "CURRENT" ? row.match : uuid(row.match, "earlier check") };
  });
  if (new Set(rows.map((row) => row.id)).size !== rows.length) throw new InventoryError(422, "Each batch can only be listed once.");
  return rows;
}
export function parseAllergenInput(value: unknown): AllergenInput {
  const v = object(value, ["action", "expectedLocationId", "expectedRevision", "requestKey", "contains", "mayContain", "details", "evidence", "wholeLabelRead", "batches"]);
  if (!Number.isSafeInteger(v.expectedRevision) || Number(v.expectedRevision) < 0) throw new InventoryError(422, "Reload this product before saving.");
  const base = { expectedLocationId: uuid(v.expectedLocationId, "restaurant"), expectedRevision: Number(v.expectedRevision), requestKey: uuid(v.requestKey, "request") };
  const action = choice(v.action, ["VERIFY", "BATCHES", "HOLD"] as const, "what to save");
  if (action === "HOLD") return { ...base, action, evidence: reason(v.evidence, "hold reason", "Say why these allergens are on hold.") };
  if (action === "BATCHES") return { ...base, action, batches: matches(v.batches) };
  const contains = codeList(v.contains, "contains"), mayContain = codeList(v.mayContain, "may contain"), details = text(v.details, "cereals and nuts", 500);
  if (contains.some((code) => mayContain.includes(code))) throw new InventoryError(422, "An allergen is either in the food or may be in it, not both.");
  if (needsNaming(contains) && !details) throw new InventoryError(422, "Name the cereals or nuts, as the label does.", { details: "For example wheat, barley or almonds." });
  // Leaving an allergen blank is a statement about the label, so someone has to make it.
  if (v.wholeLabelRead !== true) throw new InventoryError(422, "Confirm that you read the whole label.", { wholeLabelRead: "Allergens you leave blank are recorded as not on the label." });
  return { ...base, action, label: { contains, mayContain, details }, evidence: reason(v.evidence, "what you checked", "Say what you checked, such as the pack label."), batches: matches(v.batches) };
}

export const allergenViews = ["all", "check", "hold", "checked"] as const;
export type AllergenView = typeof allergenViews[number];
export type AllergenSearch = { q: string; view: AllergenView; page: number };
export const ALLERGEN_PAGE_SIZE = 25;
export function allergenSearch(params: Record<string, string | string[] | undefined>): AllergenSearch {
  const first = (key: string) => { const value = params[key]; return Array.isArray(value) ? value[0] ?? "" : value ?? ""; };
  const view = first("view"), page = first("page");
  return { q: first("q").trim().slice(0, 150), view: allergenViews.find((item) => item === view) ?? "all", page: /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1 };
}
export function allergenHref(search: AllergenSearch, changes: Partial<AllergenSearch> = {}) {
  const next = { ...search, page: 1, ...changes }, params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.view !== "all") params.set("view", next.view);
  if (next.page > 1) params.set("page", String(next.page));
  return `/allergens${params.size ? `?${params}` : ""}`;
}
export const productAllergensHref = (productId: string) => `/inventory/products/${productId}/allergens`;
/** Order matters: what needs a person comes first. LATER is never checked and not in stock here. */
export const allergenGroups = ["HOLD", "CHECK", "CHECKED", "LATER"] as const;
export type AllergenGroup = typeof allergenGroups[number];
export type AllergenRow = { id: string; name: string; brand: string | null; group: AllergenGroup; status: "VERIFIED" | "ON_HOLD" | null; label: AllergenLabel | null; reason: string | null; checkedAt: string | null; batches: number; waiting: number };
export type AllergenListing = { items: AllergenRow[]; search: AllergenSearch; counts: Record<AllergenGroup, number>; total: number; pages: number; locationId: string; locationName: string; timeZone: string };

export type ProductAllergens = {
  id: string; name: string; brand: string | null; locationId: string; locationName: string; timeZone: string; revision: number;
  /** The check that counts now, or null when the product was never checked. */
  current: { id: string; status: "VERIFIED" | "ON_HOLD"; label: AllergenLabel | null; evidence: string; recordedAt: string } | null;
  /** Free text from when the product was added. Only a hint for the first check, never proof. */
  recorded: string[] | null;
  /** Older labels that differ from the current one. A batch bought before a recipe change can still match one. */
  earlier: { id: string; label: AllergenLabel; recordedAt: string }[];
  batches: { id: string; label: string; receivedAt: string; remaining: string; unit: "G" | "KG" | "ML" | "L" | "EACH"; dateType: "USE_BY" | "BEST_BEFORE" | "NOT_APPLICABLE" | "UNKNOWN"; printedDate: string | null; match: "CURRENT" | string | null }[];
  moreBatches: boolean;
  history: { revision: number; status: "VERIFIED" | "ON_HOLD"; label: AllergenLabel | null; evidence: string; recordedAt: string }[];
};
