import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

// Reproducible app icons, drawn from the logo; no image service or external tooling required.
const root = new URL("../public/icons/", import.meta.url);
mkdirSync(root, { recursive: true });
// The "w" and the dot, in the coordinates of public/icons/logo.svg.
const letter = "M543.5 555L503.7 426.1L536 426.1L549.4 475Q552.4 486.5 555.2 498.7Q558 510.9 561 522.9Q563.9 510.9 566.9 498.7Q570 486.5 573.2 475L586.8 426.1L615.3 426.1L628.8 475Q631.9 486.5 634.9 498.6Q637.9 510.7 640.9 522.6Q643.7 510.7 646.5 498.6Q649.3 486.5 652.4 475L665.7 426.1L698.4 426.1L658.5 555L626.5 555L610.9 501.3Q608.3 492.4 605.9 483Q603.4 473.6 601 464.2Q598.7 473.6 596.2 483Q593.8 492.4 591.1 501.3L575.2 555Z";
const dot = { x: 722, y: 525, r: 34 };
// Centred, and small enough to stay inside the circle Android may crop to.
const scale = 1.4, centre = [629.85, 492.5];
const background = [7, 63, 50], white = [255, 255, 255], gold = [201, 164, 90];
const outline = flatten(letter);

/** The letter's outline as points: straight lines, plus curves cut into short ones. */
function flatten(path: string) {
  const points: number[][] = [];
  for (const [, command, values] of path.matchAll(/([MLQ])([^MLQZ]+)/g)) {
    const v = values.trim().split(/[\s,]+/).map(Number);
    if (command !== "Q") { points.push(v); continue; }
    const from = points[points.length - 1];
    for (let i = 1; i <= 8; i++) {
      const t = i / 8, at = (axis: number) => (1 - t) ** 2 * from[axis] + 2 * (1 - t) * t * v[axis] + t ** 2 * v[axis + 2];
      points.push([at(0), at(1)]);
    }
  }
  return points;
}

function inLetter(x: number, y: number) {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, ay] = outline[i], [bx, by] = outline[j];
    if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

function crc32(data: Buffer) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(kind: string, data: Buffer) {
  const type = Buffer.from(kind);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([type, data])));
  return Buffer.concat([length, type, data, checksum]);
}

function render(size: number, name: string) {
  const rows = Buffer.alloc(size * (size * 3 + 1));
  let offset = 0;
  for (let y = 0; y < size; y++) {
    rows[offset++] = 0;
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0];
      for (let sample = 0; sample < 16; sample++) {
        const px = ((x + (sample % 4 + .5) / 4) * 512 / size - 256) / scale + centre[0];
        const py = ((y + (Math.floor(sample / 4) + .5) / 4) * 512 / size - 256) / scale + centre[1];
        const colour = Math.hypot(px - dot.x, py - dot.y) <= dot.r ? gold : inLetter(px, py) ? white : background;
        for (let c = 0; c < 3; c++) sum[c] += colour[c];
      }
      for (let c = 0; c < 3; c++) rows[offset++] = Math.round(sum[c] / 16);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 2;
  writeFileSync(new URL(name, root), Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0)),
  ]));
}

for (const [size, name] of [[192, "icon-192.png"], [512, "icon-512.png"], [512, "icon-maskable-512.png"], [180, "apple-touch-icon.png"]] as const) {
  render(size, name);
}

const hex = (colour: number[]) => `#${colour.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
writeFileSync(new URL("icon.svg", root), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="100" fill="${hex(background)}"/><g transform="translate(256 256) scale(${scale}) translate(${-centre[0]} ${-centre[1]})"><path fill="${hex(white)}" d="${letter}"/><circle cx="${dot.x}" cy="${dot.y}" r="${dot.r}" fill="${hex(gold)}"/></g></svg>\n`);
