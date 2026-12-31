import assert from "node:assert/strict";
import { test } from "node:test";
import { burstSpot, fireworksSeason, untilMidnight, yearBox, yearStrokes, YEAR_HEIGHT, YEAR_WIDTH } from "@/lib/play/fireworks";

test("fireworks start at midnight on 1 January and end after 7 January, every year", () => {
  for (const year of [2026, 2027, 2031]) {
    assert.equal(fireworksSeason(new Date(year, 11, 31, 12)), false);
    assert.equal(fireworksSeason(new Date(year, 11, 31, 23, 59, 59, 999)), false);
    assert.equal(fireworksSeason(new Date(year + 1, 0, 1, 0, 0, 0)), true);
    assert.equal(fireworksSeason(new Date(year + 1, 0, 7, 23, 59, 59)), true);
    assert.equal(fireworksSeason(new Date(year + 1, 0, 8, 0, 0, 0)), false);
  }
});

test("days 1 to 7 and 31 of other months have no fireworks", () => {
  for (let month = 1; month < 11; month++) for (const day of [1, 7, 31]) assert.equal(fireworksSeason(new Date(2027, month, day)), false);
  assert.equal(fireworksSeason(new Date(2026, 11, 1)), false);
  assert.equal(fireworksSeason(new Date(2027, 0, 31)), false);
});

// The logo and "Get started" as globals.css lays them out, centred on the page.
function identity(width: number, height: number) {
  const logo = Math.min(width - 56, Math.max(270, Math.min(width * .32, 420))), tall = logo * 317 / 680 + 118;
  return { left: (width - logo) / 2, right: (width + logo) / 2, top: (height - tall) / 2, bottom: (height + tall) / 2 };
}

const screens = [[320, 568], [375, 667], [390, 844], [844, 484], [768, 1024], [1024, 768], [1280, 640], [1440, 900], [2560, 1440]];
const steps = [0, .3, .4999, .5, .7, .9999];
function everySpot(width: number, height: number) {
  const spots = [];
  for (const kind of steps) for (const size of steps) for (const zone of steps) for (const across of steps) for (const down of steps) {
    const rolls = [kind, size, zone, across, down];
    spots.push(burstSpot(width, height, () => rolls.shift() ?? 0));
  }
  return spots;
}

test("bursts stay on the page and clear of the logo, the buttons and the year", () => {
  for (const [width, height] of screens) {
    const year = yearBox(width, height), boxes = [identity(width, height), { left: year.x, right: year.x + year.width, top: year.y, bottom: year.y + year.height }];
    for (const { x, y, radius } of everySpot(width, height)) {
      const where = `${width}x${height}: ${Math.round(x)},${Math.round(y)} r${Math.round(radius)}`;
      assert.ok(x - radius >= 0 && x + radius <= width && y + radius <= height, where);
      // "Sign in" ends about 90px down the page.
      assert.ok(y - radius >= 90, where);
      for (const box of boxes) assert.ok(x + radius <= box.left || x - radius >= box.right || y + radius <= box.top || y - radius >= box.bottom, `overlap at ${where}`);
    }
  }
});

test("every screen gets small and big bursts, in more than one place on wide pages", () => {
  for (const [width, height] of screens) {
    const spots = everySpot(width, height), sizes = spots.map((spot) => spot.radius);
    assert.ok(Math.min(...sizes) < 30 && Math.max(...sizes) >= 45, `${width}x${height}`);
    if (width > height) assert.ok(spots.some((spot) => spot.x < width / 3) && spots.some((spot) => spot.x > width * 2 / 3));
  }
  const phone = everySpot(390, 844);
  assert.ok(phone.some((spot) => spot.y < 300) && phone.some((spot) => spot.y > 540));
});

test("an open page knows how long is left until midnight", () => {
  assert.equal(untilMidnight(new Date(2026, 11, 31, 23, 59, 59, 999)), 1);
  assert.equal(untilMidnight(new Date(2026, 11, 31, 23, 0)), 3_600_000);
  assert.equal(untilMidnight(new Date(2027, 0, 7, 23, 59)), 60_000);
});

test("the year fits above the logo on every screen", () => {
  for (const [width, height] of screens) {
    const year = yearBox(width, height);
    assert.ok(year.height >= 40, `${width}x${height}: ${year.height}`);
    assert.ok(year.x >= 24 && year.x + year.width <= width - 24 && year.y + year.height <= identity(width, height).top);
    // Clear of "Sign in", which is about 170px wide with its margin.
    assert.ok(year.y >= 90 || year.x + year.width <= width - 175, `${width}x${height}`);
  }
});

test("every digit is one unbroken line inside its own space, in reading order", () => {
  for (const year of [2027, 2028, 1345, 6789]) {
    const strokes = yearStrokes(year);
    assert.equal(strokes.length, 4);
    strokes.forEach(({ path, x }, place) => {
      assert.equal(path.match(/M/g)?.length, 1, path);
      const numbers = path.match(/-?[\d.]+/g)!.map(Number);
      assert.equal(numbers.length % 2, 0, path);
      numbers.forEach((value, index) => assert.ok(value >= 0 && value <= (index % 2 ? YEAR_HEIGHT : 60), `${value} in ${path}`));
      if (place) assert.ok(x >= strokes[place - 1].x + 60);
      assert.ok(x + 60 <= YEAR_WIDTH);
    });
  }
  const [two, zero, again, seven] = yearStrokes(2027).map((stroke) => stroke.path);
  assert.equal(two, again);
  assert.equal(new Set([two, zero, seven]).size, 3);
});
