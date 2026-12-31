/** New Year fireworks on the landing page: when they show, and where everything goes. */
export type Spot = { x: number; y: number; radius: number };
type Area = { left: number; right: number; top: number; bottom: number };

/** From midnight as 1 January begins to the end of 7 January, by the visitor's own clock. */
export const fireworksSeason = (date: Date) => date.getMonth() === 0 && date.getDate() <= 7;

/** Milliseconds until the visitor's next midnight, when the season can start or end. */
export const untilMidnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime() - date.getTime();

/** The logo and "Get started", centred on the page. Follows the .premium-home sizes in globals.css. */
function identity(width: number, height: number): Area {
  const logo = Math.max(270, Math.min(width * .32, 420)), tall = logo * 317 / 680 + 118;
  return { left: (width - logo) / 2, right: (width + logo) / 2, top: (height - tall) / 2, bottom: (height + tall) / 2 };
}

// "Sign in" ends about 90px down, in the right-hand corner.
const HEADER = 95;
const EDGE = 24;

// Each digit is one line, 60 wide and 100 tall, starting where a hand would start it.
const digits = [
  "M30 2C12 2 4 24 4 50C4 76 12 98 30 98C48 98 56 76 56 50C56 24 48 2 30 2",
  "M12 22L34 2L34 98",
  "M5 28C5 12 16 2 31 2C46 2 55 13 55 27C55 40 47 50 36 62L4 98L57 98",
  "M8 14C14 6 22 2 31 2C45 2 53 11 53 24C53 38 43 46 27 46C45 46 56 56 56 72C56 88 45 98 30 98C18 98 9 92 4 82",
  "M42 98L42 2L3 70L58 70",
  "M52 2L14 2L9 44C15 38 22 35 31 35C47 35 56 48 56 66C56 85 46 98 29 98C17 98 9 92 4 83",
  "M46 3C22 16 4 40 4 67C4 86 15 98 30 98C46 98 56 86 56 68C56 51 46 40 31 40C16 40 6 52 4 67",
  "M4 2L56 2C40 30 26 62 20 98",
  "M30 46C16 46 8 36 8 24C8 11 17 2 30 2C43 2 52 11 52 24C52 36 44 46 30 46C14 46 4 57 4 72C4 88 14 98 30 98C46 98 56 88 56 72C56 57 46 46 30 46",
  "M56 33C54 48 44 60 29 60C14 60 4 49 4 32C4 14 14 2 30 2C45 2 56 14 56 33C56 60 38 84 14 97",
];
export const YEAR_WIDTH = 306;
export const YEAR_HEIGHT = 100;

/** The line for each digit of a four-digit year, as an SVG path, and how far along it sits. */
export const yearStrokes = (year: number) => [...String(year)].map((digit, place) => ({ path: digits[Number(digit)], x: place * 82 }));

/** The space for the year, just above the logo and just over half its width. A wide page has room for it beside "Sign in". */
export function yearBox(width: number, height: number) {
  const logo = identity(width, height), bottom = logo.top - 26;
  const tall = Math.max(0, Math.min((logo.right - logo.left) * .58 * YEAR_HEIGHT / YEAR_WIDTH, bottom - (width > height ? 34 : HEADER)));
  const wide = tall * YEAR_WIDTH / YEAR_HEIGHT;
  return { x: (width - wide) / 2, y: bottom - tall, width: wide, height: tall };
}

/**
 * Picks a small or big burst and a place for it, clear of the logo, buttons and year:
 * beside or below the logo on a wide page, above or below it on a tall one.
 */
export function burstSpot(width: number, height: number, random: () => number): Spot {
  const between = (low: number, high: number) => low + (Math.max(low, high) - low) * random();
  const biggest = Math.max(45, Math.min(110, Math.min(width, height) * .15));
  const radius = random() < .5 ? between(20, 34) : between(biggest * .7, biggest);
  const logo = identity(width, height);
  const below = { left: EDGE, right: width - EDGE, top: logo.bottom + 10, bottom: height - EDGE };
  const areas: Area[] = width > height ? [
    { left: EDGE, right: logo.left - 10, top: HEADER, bottom: height * .9 },
    { left: logo.right + 10, right: width - EDGE, top: HEADER, bottom: height * .9 },
    { ...below, left: logo.left, right: logo.right },
  ] : [{ ...below, top: HEADER, bottom: yearBox(width, height).y - 8 }, below];
  // Sparks droop as they fade, so leave a little more room underneath.
  const roomy = areas.filter((area) => area.right - area.left >= radius * 2 && area.bottom - area.top >= radius * 2.3);
  const from = roomy.length ? roomy : [below];
  const area = from[Math.min(from.length - 1, Math.floor(random() * from.length))];
  return { x: between(area.left + radius, area.right - radius), y: between(area.top + radius, area.bottom - radius * 1.3), radius };
}
