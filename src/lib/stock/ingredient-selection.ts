import type { ProductOption } from "./views";

export const INGREDIENT_PAGE_SIZE = 50;
export const CHECK_SELECTION_LIMIT = 50;

export function toggleIngredient(selected: ProductOption[], product: ProductOption) {
  return selected.some(item => item.id === product.id) ? selected.filter(item => item.id !== product.id)
    : selected.length < CHECK_SELECTION_LIMIT ? [...selected, product] : selected;
}

export function selectIngredientPage(selected: ProductOption[], products: ProductOption[]) {
  const ids = new Set(selected.map(item => item.id));
  const additions = products.filter(item => !ids.has(item.id));
  return [...selected, ...additions.slice(0, Math.max(0, CHECK_SELECTION_LIMIT - selected.length))];
}
