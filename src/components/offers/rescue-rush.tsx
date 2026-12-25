"use client";

import { useEffect, useReducer, useRef, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { Bean, Beef, Check, Cookie, Drumstick, Fish, Popcorn, Snowflake, Soup, Trash2, Utensils, Wheat, X, type LucideIcon } from "lucide-react";
import { dateLabel, dayText, dealCard, foods, GAME_MS, lessons, newGame, PENALTY_MS, planText, play, reason, RELAXED_CARDS, rightChoice, type Answer, type Card, type Choice, type FoodKey, type Mode } from "@/lib/play/rescue-rush";
import styles from "./rescue-rush.module.css";

const foodIcons: Record<FoodKey, LucideIcon> = { chicken: Drumstick, mince: Beef, salmon: Fish, soup: Soup, pasta: Wheat, biscuits: Cookie, beans: Bean, popcorn: Popcorn };
const choices: readonly { choice: Choice; label: string; key: string; Icon: LucideIcon }[] = [
  { choice: "EAT", label: "Eat", key: "E", Icon: Utensils },
  { choice: "FREEZE", label: "Freeze", key: "F", Icon: Snowflake },
  { choice: "BIN", label: "Bin", key: "B", Icon: Trash2 },
];
const labelOf = (choice: Choice) => choices.find((item) => item.choice === choice)!.label;
const describe = (card: Card) => `${dateLabel(card.food)}: ${dayText(card.days)}. ${planText(card)}`;
const cover: Card = { food: foods.find((food) => food.key === "salmon")!, days: 1, plan: "LATER" };

// The best score stays on this device. If the browser blocks storage, it lasts until the page closes.
const bestKey = (mode: Mode) => `worth_rescue_rush_best_${mode.toLowerCase()}`;
const session: Record<Mode, number> = { TIMED: 0, RELAXED: 0 };
const listeners = new Set<() => void>();
function readBest(mode: Mode): number {
  let saved = 0;
  try { saved = Number(window.localStorage.getItem(bestKey(mode))); } catch { /* Use this visit's best. */ }
  return Math.max(Number.isSafeInteger(saved) ? saved : 0, session[mode]);
}
function saveBest(mode: Mode, score: number) {
  session[mode] = score;
  try { window.localStorage.setItem(bestKey(mode), String(score)); } catch { /* Kept for this visit only. */ }
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
const useBest = (mode: Mode) => useSyncExternalStore(subscribe, () => readBest(mode), () => 0);

/** A food pack with real thickness: the picture and the sticky note stand off its surface. */
function Pack({ card }: { card: Card }) {
  const Icon = foodIcons[card.food.key];
  return <span className={styles.pack} data-food={card.food.key}>
    {[1, 2, 3, 4, 5].map((layer) => <i key={layer} className={styles.edge} style={{ "--layer": layer } as CSSProperties} />)}
    <span className={styles.back} />
    <span className={styles.film}>{[0, 1, 2, 3, 4].map((layer) => <Icon key={layer} className={styles.picture} style={{ "--layer": layer } as CSSProperties} strokeWidth={1.6} />)}</span>
    <span className={styles.label}><span>{card.food.name}</span><small>{dateLabel(card.food)}</small><strong>{dayText(card.days)}</strong></span>
    <span className={styles.shine} />
    <span className={styles.note}>You want to eat it<strong>{card.plan === "TODAY" ? "today" : "next week"}</strong></span>
  </span>;
}

function Tub({ choice, Icon, move }: { choice: Choice; Icon: LucideIcon; move?: "bounce" | "shake" | "hint" }) {
  return <span className={styles.tub} data-tub={choice} data-move={move} aria-hidden="true">
    <span className={styles.solid}>
      {choice === "EAT" ? <><i /><i /><i /></> : <><i data-side="back" /><i data-side="left" /><i data-side="right" /><i data-side="lid" /><i data-side="front" /></>}
      <Icon className={styles.badge} size={24} strokeWidth={2.2} />
    </span>
  </span>;
}

function moveOf(choice: Choice, last: Answer | null) {
  if (!last) return undefined;
  if (last.choice === choice) return last.right ? "bounce" : "shake";
  return !last.right && rightChoice(last.card) === choice ? "hint" : undefined;
}

export function RescueRush() {
  const [game, dispatch] = useReducer(play, newGame);
  const best = { TIMED: useBest("TIMED"), RELAXED: useBest("RELAXED") };
  const section = useRef<HTMLElement>(null), stack = useRef<HTMLDivElement>(null), result = useRef<HTMLHeadingElement>(null);
  const lastPress = useRef(0);
  const { phase, mode, card, last, saved, answered, previousBest } = game;
  const costly = mode === "TIMED" && last?.choice === "EAT" && rightChoice(last.card) === "BIN";
  const feedback = last && `${last.right ? "Right." : `${labelOf(rightChoice(last.card))} it instead.`} ${reason(last.card)}`;

  useEffect(() => {
    if (phase !== "PLAYING" || mode !== "TIMED") return;
    let before = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      // The clock waits while the page is hidden or the phone is asleep.
      if (!document.hidden) dispatch({ type: "tick", ms: Math.min(now - before, 1000) });
      before = now;
    }, 200);
    return () => window.clearInterval(timer);
  }, [phase, mode]);

  useEffect(() => {
    const element = section.current;
    if (phase === "READY" || !element) return;
    (phase === "OVER" ? result.current : element)?.focus({ preventScroll: true });
    // Someone still tapping when the time runs out must not start another game.
    if (phase === "OVER") lastPress.current = performance.now() + 500;
    const { top, bottom } = element.getBoundingClientRect();
    if (top < 80 || bottom > window.innerHeight) element.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [phase]);

  useEffect(() => { if (phase === "OVER" && saved > previousBest) saveBest(mode, saved); }, [phase, mode, saved, previousBest]);

  /** Ignores the second tap of a double tap, which nobody could have aimed. */
  function pressed(at: number) {
    if (at - lastPress.current < 250) return false;
    lastPress.current = at;
    return true;
  }
  function start(event: MouseEvent, next: Mode) {
    if (pressed(event.timeStamp)) dispatch({ type: "start", mode: next, card: dealCard(Math.random), best: readBest(next) });
  }
  function answer(choice: Choice, at: number) {
    if (phase !== "PLAYING" || !card || !pressed(at)) return;
    const from = stack.current?.getBoundingClientRect(), to = section.current?.querySelector(`[data-tub="${choice}"]`)?.getBoundingClientRect();
    if (from && to) {
      stack.current!.style.setProperty("--throw-x", `${to.left + to.width / 2 - from.left - from.width / 2}px`);
      stack.current!.style.setProperty("--throw-y", `${to.top + to.height / 2 - from.top - from.height / 2}px`);
    }
    dispatch({ type: "answer", choice, next: dealCard(Math.random, card) });
  }
  // Letter keys work only while focus is inside the game, so they never get in the way elsewhere.
  function onKeyDown(event: KeyboardEvent) {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    const chosen = choices.find((item) => item.key === event.key.toUpperCase());
    if (chosen && phase === "PLAYING") { event.preventDefault(); answer(chosen.choice, event.timeStamp); }
  }

  function tilt(event: PointerEvent) {
    const element = stack.current;
    if (!element) return;
    const box = element.getBoundingClientRect();
    const x = Math.max(-1, Math.min(1, (event.clientX - box.left - box.width / 2) / box.width));
    const y = Math.max(-1, Math.min(1, (event.clientY - box.top - box.height / 2) / box.height));
    element.style.setProperty("--tilt-x", `${-y * 16}deg`); element.style.setProperty("--tilt-y", `${x * 24}deg`);
    element.style.setProperty("--shine-x", `${50 + x * 45}%`); element.style.setProperty("--shine-y", `${50 + y * 45}%`);
  }
  function rest() { for (const name of ["--tilt-x", "--tilt-y", "--shine-x", "--shine-y"]) stack.current?.style.removeProperty(name); }

  const modes = (first: string) => <div className={styles.modes}>
    <button type="button" onClick={(event) => start(event, "TIMED")}>{first}<small>{GAME_MS / 1000} seconds</small></button>
    <button type="button" onClick={(event) => start(event, "RELAXED")}>No timer<small>{RELAXED_CARDS} foods</small></button>
  </div>;
  const pile = (front: Card) => <div className={styles.stage} aria-hidden="true">
    <div ref={stack} className={styles.stack}>
      <div className={styles.tilt}>
        <i className={styles.under} /><i className={styles.under} />
        <div key={answered} className={styles.flip}><Pack card={front} /></div>
      </div>
      {last && <div key={answered} className={styles.thrown}><Pack card={last.card} /></div>}
    </div>
  </div>;

  return <section ref={section} className={styles.game} data-phase={phase} aria-labelledby="rescue-rush" tabIndex={-1} onKeyDown={onKeyDown}
    onPointerDown={tilt} onPointerMove={tilt} onPointerLeave={rest} onPointerCancel={rest} onPointerUp={(event) => { if (event.pointerType !== "mouse") rest(); }}>
    <p className="sr-only" aria-live="polite" aria-atomic="true">{phase === "PLAYING" && card && `${feedback ?? ""}${costly ? ` You lose ${PENALTY_MS / 1000} seconds.` : ""} ${last ? "Next: " : ""}${card.food.name}. ${describe(card)}`}</p>

    {phase === "READY" && <div className={styles.intro}>
      <div>
        <h2 id="rescue-rush">Rescue Rush</h2>
        <p>Eat it, freeze it or bin it? Read the date on each food, put it in the right place, and learn what use-by and best-before dates really mean.</p>
        {modes("Play")}
        {best.TIMED > 0 && <p className={styles.best}>Your best in {GAME_MS / 1000} seconds: {best.TIMED}</p>}
      </div>
      {pile(cover)}
    </div>}

    {phase === "PLAYING" && card && <>
      <h2 id="rescue-rush" className="sr-only">Rescue Rush</h2>
      <div className={styles.status}>
        <p>Saved <strong key={saved}>{saved}</strong></p>
        {mode === "TIMED"
          ? <p role="timer" className={styles.clock} data-low={game.left <= 10_000}><span className="sr-only">Seconds left: </span>{Math.ceil(game.left / 1000)}{costly && <em key={answered} aria-hidden="true">−{PENALTY_MS / 1000}</em>}</p>
          : <p className={styles.count}>Food {answered + 1} of {RELAXED_CARDS}</p>}
        <button type="button" onClick={() => { dispatch({ type: "stop" }); section.current?.focus({ preventScroll: true }); }}>Stop</button>
      </div>
      <div className={styles.bar} aria-hidden="true"><i style={{ transform: `scaleX(${mode === "TIMED" ? game.left / GAME_MS : answered / RELAXED_CARDS})` }} /></div>
      {pile(card)}
      <p className={styles.feedback} data-right={last?.right} aria-hidden="true">{last ? <>{last.right ? <Check size={18} strokeWidth={3} /> : <X size={18} strokeWidth={3} />}<span>{feedback}</span></> : <span>Where should this go?</span>}</p>
      <div className={styles.worktop}>
        {choices.map((item) => <button key={item.choice} type="button" aria-keyshortcuts={item.key} onClick={(event) => answer(item.choice, event.timeStamp)}>
          <Tub key={answered} choice={item.choice} Icon={item.Icon} move={moveOf(item.choice, last)} />
          <span className={styles.key}>{item.label}<kbd aria-hidden="true">{item.key}</kbd></span>
        </button>)}
      </div>
    </>}

    {phase === "OVER" && <div className={styles.over}>
      <h2 id="rescue-rush" ref={result} tabIndex={-1}>{answered ? `You saved ${saved} of ${answered} ${answered === 1 ? "food" : "foods"}` : "Time’s up"}</h2>
      <p>{saved > previousBest ? (previousBest ? `That’s your new best. It was ${previousBest}.` : "That’s your first score to beat.") : `Your best is ${Math.max(previousBest, saved)}.`}</p>
      {game.mistakes.length > 0
        ? <><h3>Remember for next time</h3><ul role="list">{lessons(game.mistakes).map(({ card: missed }) => {
          const Icon = foodIcons[missed.food.key];
          return <li key={reason(missed)}><Icon size={26} strokeWidth={1.8} aria-hidden="true" /><div><strong>{labelOf(rightChoice(missed))} the {missed.food.name.toLowerCase()}</strong><small>{describe(missed)}</small><p>{reason(missed)}</p></div></li>;
        })}</ul></>
        : answered > 0 && <p>You didn’t get one wrong.</p>}
      {modes("Play again")}
    </div>}

    <p className={styles.reminder}>This is a game. Always follow the label on your own food.</p>
  </section>;
}
