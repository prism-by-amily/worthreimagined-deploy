"use client";

import { useEffect, useRef, type ReactNode } from "react";

const TILE_WIDTH = 1024;
const ROW_HEIGHT = 16;
const rows = [
  ["ingredients", "harvest", "nourish", "share", "community", "surplus", "purpose", "reimagine"],
  ["purpose", "kitchens", "seasonal", "grow", "reimagine", "fresh", "opportunity", "together"],
  ["care", "gather", "preserve", "potential", "every ingredient", "nurture", "food futures"],
  ["reimagine", "nourish", "purpose", "connection", "ingredients", "tomorrow", "seasonal"],
  ["gather", "opportunity", "care", "surplus", "possibilities", "preserve", "kitchens", "share"],
  ["potential", "goodness", "community", "harvest", "reimagine", "nourish", "tomorrow"],
];
const TILE_HEIGHT = rows.length * ROW_HEIGHT;
type TrailPoint = { x: number; y: number; at: number };

export function HomeBackground({ children }: { children: ReactNode }) {
  const surface = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = surface.current;
    const drawing = canvas.current;
    const context = drawing?.getContext("2d");
    if (!element || !drawing || !context) return;
    const tile = document.createElement("canvas");
    const ink = tile.getContext("2d");
    const glow = document.createElement("canvas");
    const glowInk = glow.getContext("2d");
    if (!ink || !glowInk) return;

    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = preference.matches;
    let width = 0, height = 0, ratio = 1;
    let pattern: CanvasPattern | null = null;
    let glowPattern: CanvasPattern | null = null;
    let frame = 0, previousFrame = 0, offset = 0;
    let previousPointer: { x: number; y: number; at: number } | null = null;
    let trail: TrailPoint[] = [];

    function resize() {
      if (!element || !drawing || !context || !ink || !glowInk) return;
      // Phone browsers change the height as the address bar hides; that shouldn't end a swipe's comet.
      if (element.clientWidth !== width) trail = [];
      width = element.clientWidth;
      height = element.clientHeight;
      ratio = Math.min(window.devicePixelRatio || 1, 2);
      drawing.width = Math.round(width * ratio);
      drawing.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      glow.width = drawing.width;
      glow.height = drawing.height;
      glowInk.setTransform(ratio, 0, 0, ratio, 0, 0);
      tile.width = TILE_WIDTH * ratio;
      tile.height = TILE_HEIGHT * ratio;
      ink.setTransform(ratio, 0, 0, ratio, 0, 0);
      ink.font = "11px monospace";
      ink.fillStyle = "#c56d3d";
      rows.forEach((vocabulary, row) => {
        let x = 0, index = 0;
        while (x < TILE_WIDTH) {
          const text = vocabulary[index++ % vocabulary.length];
          const wordWidth = ink.measureText(text).width;
          if (x + wordWidth > TILE_WIDTH) break;
          ink.fillText(text, x, row * ROW_HEIGHT + 12);
          x += wordWidth + 11;
        }
      });
      pattern = context.createPattern(tile, "repeat");
      pattern?.setTransform(new DOMMatrix().scale(1 / ratio));
      glowPattern = glowInk.createPattern(tile, "repeat");
      glowPattern?.setTransform(new DOMMatrix().scale(1 / ratio));
    }

    function follow(at: { clientX: number; clientY: number }) {
      if (!element) return;
      const bounds = element.getBoundingClientRect();
      const x = at.clientX - bounds.left, y = at.clientY - bounds.top;
      const now = performance.now();
      const previous = previousPointer;
      if (previous && x === previous.x && y === previous.y) return;
      // The head stays at the pointer; older positions form the meteor tail.
      if (previous && now - previous.at < 120 && !reducedMotion) {
        const steps = Math.min(50, Math.ceil(Math.hypot(x - previous.x, y - previous.y) / 8));
        for (let step = 1; step < steps; step++) {
          trail.push({ x: previous.x + (x - previous.x) * step / steps, y: previous.y + (y - previous.y) * step / steps, at: previous.at + (now - previous.at) * step / steps });
        }
      }
      trail.push({ x, y, at: now });
      trail = trail.slice(-120);
      previousPointer = { x, y, at: now };
    }

    function move(event: PointerEvent) {
      if (event.pointerType !== "touch") follow(event);
    }

    // Fingers use touch events: the browser cancels pointer events once the page
    // scrolls. A new touch starts its own comet, and a pinch draws nothing.
    function touch(event: TouchEvent) {
      if (event.type === "touchstart") leave();
      if (event.touches.length === 1) follow(event.touches[0]);
      else { leave(); trail = []; }
    }

    function paint(now: number) {
      if (!context || !glowInk) return;
      if (now - previousFrame >= 1000 / 30) {
        const elapsed = previousFrame ? Math.min(now - previousFrame, 80) : 0;
        previousFrame = now;
        if (!reducedMotion) offset = (offset + elapsed * .0057) % TILE_WIDTH;
        context.clearRect(0, 0, width, height);
        if (pattern) {
          context.save();
          context.translate(-offset, 0);
          context.globalAlpha = .065;
          context.fillStyle = pattern;
          context.fillRect(offset, 0, width, height);
          context.restore();
        }
        trail = trail.filter((point) => now - point.at < 1400);
        if (trail.length && glowPattern) {
          glowInk.globalCompositeOperation = "source-over";
          glowInk.clearRect(0, 0, width, height);
          let distance = 0;
          for (let index = trail.length - 1; index >= 0; index--) {
            const point = trail[index];
            const ahead = trail[index + 1];
            if (ahead) distance += Math.hypot(ahead.x - point.x, ahead.y - point.y);
            if (distance > 420 || (reducedMotion && ahead)) break;
            const life = Math.max(0, 1 - (now - point.at) / 1400);
            const taper = 1 - distance / 420;
            const radius = 12 + 48 * taper * Math.sqrt(life);
            const intensity = life ** 1.5 * (ahead ? .24 * taper : .85);
            const light = glowInk.createRadialGradient(point.x, point.y, 0, point.x, point.y, radius);
            light.addColorStop(0, `rgba(255,255,255,${intensity})`);
            light.addColorStop(.35, `rgba(255,255,255,${intensity * .65})`);
            light.addColorStop(1, "rgba(255,255,255,0)");
            glowInk.fillStyle = light;
            glowInk.fillRect(point.x - radius, point.y - radius, radius * 2, radius * 2);
          }
          // A faint halo and the revealed words share the same tapered trail.
          context.globalAlpha = .12;
          context.drawImage(glow, 0, 0, width, height);
          glowInk.globalCompositeOperation = "source-in";
          glowInk.save();
          glowInk.translate(-offset, 0);
          glowInk.fillStyle = glowPattern;
          glowInk.fillRect(offset, 0, width, height);
          glowInk.restore();
          context.globalAlpha = .8;
          context.drawImage(glow, 0, 0, width, height);
          context.globalAlpha = 1;
        }

      }
      frame = requestAnimationFrame(paint);
    }

    function leave() { previousPointer = null; }
    function changePreference() { reducedMotion = preference.matches; previousPointer = null; trail = []; }
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    resize();
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerleave", leave);
    // Passive, so the comet can never hold up scrolling.
    element.addEventListener("touchstart", touch, { passive: true });
    element.addEventListener("touchmove", touch, { passive: true });
    element.addEventListener("touchend", leave);
    element.addEventListener("touchcancel", leave);
    preference.addEventListener("change", changePreference);
    frame = requestAnimationFrame(paint);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerleave", leave);
      element.removeEventListener("touchstart", touch);
      element.removeEventListener("touchmove", touch);
      element.removeEventListener("touchend", leave);
      element.removeEventListener("touchcancel", leave);
      preference.removeEventListener("change", changePreference);
    };
  }, []);

  return (
    <div ref={surface} className="worth-home home-word-background">
      <canvas ref={canvas} className="home-word-layer" aria-hidden="true" />
      {children}
    </div>
  );
}
