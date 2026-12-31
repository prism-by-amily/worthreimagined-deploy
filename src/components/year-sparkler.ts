import { YEAR_WIDTH, yearStrokes, type yearBox } from "@/lib/play/fireworks";

const WRITE_MS = 2800, HOLD_MS = 7000, FADE_MS = 1500;
export const YEAR_MS = WRITE_MS + HOLD_MS + FADE_MS;

// A soft gold halo, a deeper line that reads on pale paper, and a bright centre. Widths are in the digits' own units.
const layers = [
  { color: "#e0a63a", width: 17, alpha: .1 },
  { color: "#e0a63a", width: 10, alpha: .2 },
  { color: "#b97f24", width: 4.6, alpha: 1 },
  { color: "#ffe9b0", width: 1.5, alpha: .95 },
];
const sparkColors = ["#c79a3f", "#c56d3d", "#b97f24"];

type Point = { x: number; y: number };
type Spark = Point & { vx: number; vy: number; at: number; lasts: number; color: string };

/** Writes the year in the air with a sparkler, one line per digit, then lets it glow and fade. */
export function yearSparkler(year: number) {
  let total = 0;
  const digits = yearStrokes(year).map(({ path, x }) => {
    const line = document.createElementNS("http://www.w3.org/2000/svg", "path");
    line.setAttribute("d", path);
    const length = line.getTotalLength(), start = total;
    total += length;
    return { x, line, shape: new Path2D(path), length, start };
  });
  let sparks: Spark[] = [];
  let previousAge = 0, owed = 0;

  function pointAt(distance: number): Point {
    const digit = digits.findLast((item) => distance >= item.start) ?? digits[0];
    const { x, y } = digit.line.getPointAtLength(distance - digit.start);
    return { x: x + digit.x, y };
  }

  return function draw(context: CanvasRenderingContext2D, box: ReturnType<typeof yearBox>, age: number) {
    if (age < previousAge) { sparks = []; previousAge = 0; owed = 0; }
    const elapsed = Math.min(age - previousAge, 80);
    previousAge = age;
    const scale = box.width / YEAR_WIDTH;
    const written = Math.min(1, age / WRITE_MS) * total;
    const writing = age < WRITE_MS;
    const fade = Math.max(0, 1 - Math.max(0, age - WRITE_MS - HOLD_MS) / FADE_MS);

    context.save();
    context.translate(box.x, box.y);
    context.scale(scale, scale);
    context.lineCap = "round";
    context.lineJoin = "round";
    const shimmer = .85 + .15 * Math.sin(age / 260);
    for (const layer of layers) {
      context.strokeStyle = layer.color;
      context.lineWidth = layer.width;
      context.globalAlpha = layer.alpha * fade * (layer.alpha < .5 ? shimmer : 1);
      for (const digit of digits) {
        const drawn = Math.min(digit.length, written - digit.start);
        if (drawn <= 0) continue;
        context.save();
        context.translate(digit.x, 0);
        // One dash as long as the part written so far.
        context.setLineDash(drawn < digit.length ? [drawn, digit.length * 2] : []);
        context.stroke(digit.shape);
        context.restore();
      }
    }
    context.restore();

    // Plenty of sparks fly off the tip while it writes; now and then one drops from the finished year.
    owed += fade > .3 ? elapsed / (writing ? 9 : 110) : 0;
    for (; owed >= 1; owed--) {
      const from = pointAt(writing ? written : Math.random() * total);
      const angle = Math.random() * Math.PI * 2, speed = (writing ? 20 + Math.random() * 60 : 8 + Math.random() * 14) * (.5 + scale * .6);
      sparks.push({ x: box.x + from.x * scale, y: box.y + from.y * scale, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, at: age, lasts: 280 + Math.random() * 420, color: sparkColors[Math.floor(Math.random() * sparkColors.length)] });
    }
    sparks = sparks.filter((spark) => age - spark.at < spark.lasts);
    context.lineCap = "round";
    context.lineWidth = 1.2;
    for (const spark of sparks) {
      const place = (seconds: number) => [spark.x + spark.vx * seconds, spark.y + spark.vy * seconds + 45 * seconds * seconds] as const;
      const seconds = (age - spark.at) / 1000;
      context.globalAlpha = .9 * (1 - (age - spark.at) / spark.lasts);
      context.strokeStyle = spark.color;
      context.beginPath();
      context.moveTo(...place(Math.max(0, seconds - .07)));
      context.lineTo(...place(seconds));
      context.stroke();
    }
    if (writing) {
      const tip = pointAt(written), x = box.x + tip.x * scale, y = box.y + tip.y * scale, radius = 9 * (.5 + scale * .6);
      const light = context.createRadialGradient(x, y, 0, x, y, radius);
      light.addColorStop(0, "#fff6d8");
      light.addColorStop(.3, "#f0b94acc");
      light.addColorStop(1, "#f0b94a00");
      context.globalAlpha = 1;
      context.fillStyle = light;
      context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
  };
}
