"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Pause, Play } from "lucide-react";
import { burstSpot, fireworksSeason, untilMidnight, yearBox, type Spot } from "@/lib/play/fireworks";
import { YEAR_MS, yearSparkler } from "./year-sparkler";
import styles from "./fireworks.module.css";

const RISE_MS = 600;
const YEAR_REST_MS = 2500;
// Copper, green and gold from the landing page. Fine strokes, because a glow doesn't show on pale paper.
const palettes = [["#c56d3d", "#c79a3f"], ["#257753", "#c79a3f"], ["#c79a3f", "#c56d3d"]];

type Spark = { angle: number; reach: number; color: string };
type Burst = Spot & { at: number; lasts: number; color: string; sparks: Spark[] };

const reducedMotion = "(prefers-reduced-motion: reduce)";
function subscribe(listener: () => void) {
  const preference = window.matchMedia(reducedMotion);
  preference.addEventListener("change", listener);
  // Starts and ends the show at midnight on a page that is already open. Checking at least
  // once a minute keeps it on time if the device sleeps or its clock is corrected.
  let timer = 0;
  const wait = () => { timer = window.setTimeout(() => { listener(); wait(); }, Math.min(untilMidnight(new Date()), 60_000)); };
  wait();
  return () => { window.clearTimeout(timer); preference.removeEventListener("change", listener); };
}
// Decided in the browser: the page is prerendered, so the server's date would be the build date.
const wanted = () => !window.matchMedia(reducedMotion).matches && fireworksSeason(new Date());

function newBurst(width: number, height: number, at: number, others: Burst[]): Burst {
  // Look for a place away from the bursts already in the air.
  let spot = burstSpot(width, height, Math.random);
  for (let tries = 0; tries < 8 && others.some((other) => Math.hypot(other.x - spot.x, other.y - spot.y) < other.radius + spot.radius + 12); tries++) spot = burstSpot(width, height, Math.random);
  const [color, accent] = palettes[Math.floor(Math.random() * palettes.length)];
  const count = Math.round(12 + spot.radius * .22);
  const sparks = Array.from({ length: count }, (_, index) => ({
    angle: (index + Math.random() * .5) / count * Math.PI * 2,
    reach: index % 3 === 0 ? .5 + Math.random() * .15 : .85 + Math.random() * .15,
    color: index % 3 === 0 ? accent : color,
  }));
  return { ...spot, at, lasts: 1300 + spot.radius * 8, color, sparks };
}

function drawRise(context: CanvasRenderingContext2D, x: number, y: number, rise: number, color: string, age: number) {
  const progress = 1 - (1 - age / RISE_MS) ** 2, head = y + rise * (1 - progress);
  context.globalAlpha = .55;
  context.strokeStyle = color;
  context.lineWidth = 1.4;
  context.beginPath();
  context.moveTo(x, Math.min(y + rise, head + 16 * (1 - progress) + 2));
  context.lineTo(x, head);
  context.stroke();
}

function drawBurst(context: CanvasRenderingContext2D, burst: Burst, age: number) {
  if (age < RISE_MS) return drawRise(context, burst.x, burst.y, burst.radius * 1.6, burst.color, age);
  const progress = Math.min(1, (age - RISE_MS) / burst.lasts);
  const point = (spark: Spark, at: number) => {
    const distance = burst.radius * spark.reach * (1 - (1 - at) ** 3);
    return [burst.x + Math.cos(spark.angle) * distance, burst.y + Math.sin(spark.angle) * distance + burst.radius * .3 * at * at] as const;
  };
  context.globalAlpha = .85 * (1 - progress) ** 1.2;
  context.lineWidth = .6 + (1 + burst.radius * .014) * (1 - progress);
  for (const spark of burst.sparks) {
    context.strokeStyle = spark.color;
    context.beginPath();
    context.moveTo(...point(spark, Math.max(0, progress - .14)));
    context.lineTo(...point(spark, progress));
    context.stroke();
  }
}

export function Fireworks() {
  const show = useSyncExternalStore(subscribe, wanted, () => false);
  const [paused, setPaused] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const drawing = canvas.current;
    const context = drawing?.getContext("2d");
    if (!show || paused || !drawing || !context) return;
    let width = 0, height = 0, frame = 0, timer = 0, yearTimer = 0;
    let bursts: Burst[] = [];
    let yearAt: number | null = null;
    const drawYear = yearSparkler(new Date().getFullYear());

    // Setting the size also wipes the canvas, including a burst left frozen by a pause.
    function resize() {
      if (!drawing || !context) return;
      width = drawing.clientWidth;
      height = drawing.clientHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      drawing.width = Math.round(width * ratio);
      drawing.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    }

    function paint(now: number) {
      frame = 0;
      if (!context) return;
      context.clearRect(0, 0, width, height);
      context.lineCap = "round";
      bursts = bursts.filter((burst) => now - burst.at < RISE_MS + burst.lasts);
      // A frame's time can fall just before the launch that asked for it.
      for (const burst of bursts) drawBurst(context, burst, Math.max(0, now - burst.at));
      if (yearAt !== null && now - yearAt >= YEAR_MS) yearAt = null;
      if (yearAt !== null) drawYear(context, yearBox(width, height), Math.max(0, now - yearAt));
      if (bursts.length || yearAt !== null) animate();
    }
    function animate() { if (!frame) frame = requestAnimationFrame(paint); }

    // Two or three are in the air at a time.
    function launch() {
      timer = window.setTimeout(launch, 550 + Math.random() * 750);
      if (document.hidden) return;
      const now = performance.now();
      bursts.push(newBurst(width, height, now, bursts));
      animate();
    }

    function launchYear() {
      // In a hidden tab, keep checking so the year is written as soon as someone looks.
      yearTimer = window.setTimeout(launchYear, document.hidden ? 500 : YEAR_MS + YEAR_REST_MS);
      if (document.hidden) return;
      yearAt = performance.now();
      animate();
    }

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(drawing);
    // Let a page that has just loaded settle first. At midnight on an open page, start at once.
    const settle = performance.now() < 3000 ? 700 : 0;
    timer = window.setTimeout(launch, settle);
    yearTimer = window.setTimeout(launchYear, settle);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(yearTimer);
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [show, paused]);

  if (!show) return null;
  const Icon = paused ? Play : Pause;
  return <>
    <canvas ref={canvas} className={styles.sky} data-paused={paused || undefined} aria-hidden="true" />
    <button type="button" className={styles.toggle} aria-label={paused ? "Play fireworks" : "Pause fireworks"} onClick={() => setPaused(!paused)}>
      <Icon size={15} strokeWidth={1.6} aria-hidden="true" />
    </button>
  </>;
}
