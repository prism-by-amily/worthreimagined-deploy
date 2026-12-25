import assert from "node:assert/strict";
import { test } from "node:test";
import { dateLabel, dayText, dealCard, deck, foods, GAME_MS, lessons, newGame, PENALTY_MS, play, reason, RELAXED_CARDS, rightChoice, type Card, type Choice, type Game } from "@/lib/play/rescue-rush";

const food = (key: string) => foods.find((item) => item.key === key)!;
const past: Card = { food: food("salmon"), days: -1, plan: "TODAY" };
const tonight: Card = { food: food("salmon"), days: 1, plan: "TODAY" };
const later: Card = { food: food("chicken"), days: 2, plan: "LATER" };
const dry: Card = { food: food("biscuits"), days: -10, plan: "TODAY" };
const start = (card: Card, mode: "TIMED" | "RELAXED" = "TIMED", best = 0) => play(newGame, { type: "start", mode, card, best });
const answer = (game: Game, choice: Choice, next: Card = tonight) => play(game, { type: "answer", choice, next });

test("the right answers follow the Food Standards Agency", () => {
  assert.equal(rightChoice(past), "BIN");
  assert.equal(rightChoice({ ...past, plan: "LATER" }), "BIN");
  assert.equal(rightChoice(tonight), "EAT");
  assert.equal(rightChoice(later), "FREEZE");
  assert.equal(rightChoice(dry), "EAT");
});

test("no card says to eat or freeze food past its use-by date, or to bin food for its best-before date", () => {
  for (const card of deck.flat()) {
    if (card.food.dateType === "USE_BY" && card.days < 0) { assert.equal(rightChoice(card), "BIN"); assert.match(reason(card), /^Never eat food after its use-by date/); }
    else assert.notEqual(rightChoice(card), "BIN");
    if (card.food.dateType === "BEST_BEFORE") assert.match(reason(card), /quality, not safety/);
  }
});

test("the deck leaves out arguable cards", () => {
  const cards = deck.flat();
  assert.ok(cards.every((card) => card.days !== 0), "nothing is due today");
  assert.ok(cards.every((card) => card.food.dateType === "USE_BY" || card.days < 0 && card.plan === "TODAY"));
  assert.deepEqual(new Set(cards.map((card) => card.food.key)), new Set(foods.map((item) => item.key)));
  assert.deepEqual(new Set(cards.map(rightChoice)), new Set(["EAT", "FREEZE", "BIN"]));
});

test("dealing covers every kind of decision and never repeats a food twice running", () => {
  let seed = 7, previous: Card | null = null;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const seen = new Map<Choice, number>();
  for (let index = 0; index < 2000; index++) {
    const card = dealCard(random, previous);
    assert.notEqual(card.food.key, previous?.food.key);
    seen.set(rightChoice(card), (seen.get(rightChoice(card)) ?? 0) + 1); previous = card;
  }
  for (const choice of ["EAT", "FREEZE", "BIN"] as const) assert.ok(seen.get(choice)! > 300, choice);
  assert.ok(dealCard(() => 1), "a random value of 1 still deals a card");
});

test("only eating food past its use-by date costs time", () => {
  assert.equal(answer(start(past), "EAT").left, GAME_MS - PENALTY_MS);
  assert.equal(answer(start(past), "FREEZE").left, GAME_MS);
  assert.equal(answer(start(dry), "BIN").left, GAME_MS);
  assert.equal(answer(start(past), "BIN").left, GAME_MS);
});

test("right answers are saved and mistakes are kept with their reason", () => {
  const game = answer(answer(start(past, "TIMED", 4), "BIN", later), "EAT", dry);
  assert.deepEqual([game.saved, game.answered, game.previousBest], [1, 2, 4]);
  assert.deepEqual(game.mistakes, [{ card: later, choice: "EAT", right: false }]);
  assert.equal(game.last?.right, false);
  assert.equal(game.card, dry);
});

test("a timed game ends when the clock or a penalty runs out, and then ignores answers", () => {
  const ticked = play(start(past), { type: "tick", ms: GAME_MS - 3000 });
  assert.equal(ticked.phase, "PLAYING");
  const over = answer(ticked, "EAT");
  assert.deepEqual([over.phase, over.left], ["OVER", 0]);
  assert.equal(answer(over, "BIN"), over);
  assert.equal(play(start(past), { type: "tick", ms: GAME_MS + 1 }).phase, "OVER");
});

test("the no-timer game has no clock or penalty and ends after ten foods", () => {
  let game = start(past, "RELAXED");
  assert.equal(play(game, { type: "tick", ms: GAME_MS }), game);
  for (let index = 0; index < RELAXED_CARDS; index++) { assert.equal(game.phase, "PLAYING"); game = answer(game, "EAT", past); }
  assert.deepEqual([game.phase, game.answered, game.left], ["OVER", RELAXED_CARDS, GAME_MS]);
});

test("the end screen gives up to three different lessons, the dangerous one first", () => {
  const wrong = (card: Card, choice: Choice) => ({ card, choice, right: false });
  const list = lessons([wrong(dry, "BIN"), wrong(dry, "FREEZE"), wrong(later, "EAT"), wrong(tonight, "BIN"), wrong(past, "EAT"), wrong({ ...past, plan: "LATER" }, "FREEZE")]);
  assert.equal(list.length, 3);
  assert.equal(list[0].card, past);
  assert.deepEqual(list.map((item) => rightChoice(item.card)), ["BIN", "EAT", "FREEZE"], "food past its use-by date is one lesson, not two");
});

test("dates read naturally", () => {
  assert.deepEqual([-1, -5, 1, 2].map(dayText), ["yesterday", "5 days ago", "tomorrow", "in 2 days"]);
  assert.deepEqual([dateLabel(food("soup")), dateLabel(food("pasta"))], ["Use by", "Best before"]);
});
