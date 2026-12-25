/**
 * Rescue Rush: the rules and scoring of the game on the Available food page.
 *
 * It teaches people what is safe to eat, so the answers follow the Food
 * Standards Agency (www.gov.uk/understanding-food-labelling/best-before-and-use-by-dates).
 * Every card must have one right answer: leave out anything people could argue
 * about, such as eggs past their best-before date or freezing on the last day.
 */
export type Choice = "EAT" | "FREEZE" | "BIN";
export type FoodKey = "chicken" | "mince" | "salmon" | "soup" | "pasta" | "biscuits" | "beans" | "popcorn";
export type Food = { key: FoodKey; name: string; dateType: "USE_BY" | "BEST_BEFORE" };
/** `days` counts from today: -1 is yesterday. "LATER" is always after the printed date. */
export type Card = { food: Food; days: number; plan: "TODAY" | "LATER" };
export type Answer = { card: Card; choice: Choice; right: boolean };
export type Mode = "TIMED" | "RELAXED";

// Use-by foods are chilled and freeze well. Best-before foods are dry or tinned.
export const foods: readonly Food[] = [
  { key: "chicken", name: "Chicken", dateType: "USE_BY" },
  { key: "mince", name: "Beef mince", dateType: "USE_BY" },
  { key: "salmon", name: "Salmon", dateType: "USE_BY" },
  { key: "soup", name: "Fresh soup", dateType: "USE_BY" },
  { key: "pasta", name: "Dried pasta", dateType: "BEST_BEFORE" },
  { key: "biscuits", name: "Biscuits", dateType: "BEST_BEFORE" },
  { key: "beans", name: "Tinned beans", dateType: "BEST_BEFORE" },
  { key: "popcorn", name: "Popcorn", dateType: "BEST_BEFORE" },
];

export const GAME_MS = 60_000;
export const PENALTY_MS = 5_000;
export const RELAXED_CARDS = 10;

/** Every card the game can deal, grouped so each kind of decision comes up often. */
export const deck: readonly (readonly Card[])[] = (() => {
  const useBy = foods.filter((food) => food.dateType === "USE_BY"), bestBefore = foods.filter((food) => food.dateType === "BEST_BEFORE");
  const cards = (from: Food[], days: number[], plans: Card["plan"][]) => from.flatMap((food) => days.flatMap((day) => plans.map((plan) => ({ food, days: day, plan }))));
  return [cards(useBy, [-1, -2, -3], ["TODAY", "LATER"]), cards(useBy, [1, 2], ["TODAY"]), cards(useBy, [1, 2], ["LATER"]), cards(bestBefore, [-2, -5, -10], ["TODAY"])];
})();

/** Deals a card with a different food from the last one, so the change is easy to see. */
export function dealCard(random: () => number, previous?: Card | null): Card {
  const pick = <T,>(from: readonly T[]) => from[Math.min(from.length - 1, Math.floor(random() * from.length))];
  return pick(pick(deck).filter((card) => card.food.key !== previous?.food.key));
}

export function rightChoice({ food, days, plan }: Card): Choice {
  if (food.dateType === "BEST_BEFORE") return "EAT";
  if (days < 0) return "BIN";
  return plan === "TODAY" ? "EAT" : "FREEZE";
}

export function reason(card: Card): string {
  if (card.food.dateType === "BEST_BEFORE") return "Best before is about quality, not safety. Check it looks and smells fine, then enjoy it.";
  if (card.days < 0) return `Never eat food after its use-by date${card.plan === "TODAY" ? ", even if it looks and smells fine." : ". It’s too late to freeze it."}`;
  return card.plan === "TODAY" ? "It’s still within its use-by date, and you want it today." : "It would pass its use-by date before then. Freezing it in time keeps it for later.";
}

export const dateLabel = (food: Food) => food.dateType === "USE_BY" ? "Use by" : "Best before";
export function dayText(days: number): string {
  if (days === -1) return "yesterday";
  if (days === 1) return "tomorrow";
  return days < 0 ? `${-days} days ago` : `in ${days} days`;
}
export const planText = (card: Card) => `You want to eat it ${card.plan === "TODAY" ? "today" : "next week"}.`;

export type Game = {
  phase: "READY" | "PLAYING" | "OVER"; mode: Mode; card: Card | null;
  saved: number; answered: number; left: number;
  last: Answer | null; mistakes: Answer[]; previousBest: number;
};
export type Move =
  | { type: "start"; mode: Mode; card: Card; best: number }
  | { type: "answer"; choice: Choice; next: Card }
  | { type: "tick"; ms: number }
  | { type: "stop" };

export const newGame: Game = { phase: "READY", mode: "TIMED", card: null, saved: 0, answered: 0, left: GAME_MS, last: null, mistakes: [], previousBest: 0 };

export function play(game: Game, move: Move): Game {
  if (move.type === "start") return { ...newGame, phase: "PLAYING", mode: move.mode, card: move.card, previousBest: move.best };
  if (move.type === "stop") return newGame;
  if (game.phase !== "PLAYING" || !game.card) return game;
  if (move.type === "tick") {
    if (game.mode === "RELAXED") return game;
    const left = Math.max(0, game.left - move.ms);
    return { ...game, left, phase: left ? "PLAYING" : "OVER" };
  }
  const { card } = game;
  const last: Answer = { card, choice: move.choice, right: move.choice === rightChoice(card) };
  // Only the dangerous mistake costs time: eating food past its use-by date.
  const dangerous = move.choice === "EAT" && rightChoice(card) === "BIN";
  const left = game.mode === "TIMED" && dangerous ? Math.max(0, game.left - PENALTY_MS) : game.left;
  const answered = game.answered + 1;
  const over = game.mode === "RELAXED" ? answered >= RELAXED_CARDS : left === 0;
  return { ...game, phase: over ? "OVER" : "PLAYING", card: move.next, saved: game.saved + (last.right ? 1 : 0), answered, left, last, mistakes: last.right ? game.mistakes : [...game.mistakes, last] };
}

/** Up to three different lessons from the mistakes, the dangerous one first. */
export function lessons(mistakes: readonly Answer[]): Answer[] {
  const seen = new Set<string>();
  return [...mistakes].sort((a, b) => Number(rightChoice(b.card) === "BIN") - Number(rightChoice(a.card) === "BIN"))
    .filter(({ card }) => { const rule = card.food.dateType + rightChoice(card); return !seen.has(rule) && seen.add(rule); }).slice(0, 3);
}
