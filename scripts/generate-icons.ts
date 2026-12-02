import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

// Reproducible geometric PWA icons; no image service or external tooling required.
const root = new URL("../public/icons/", import.meta.url);
mkdirSync(root, { recursive: true });
const points = [[122, 170], [172, 342], [256, 220], [340, 342], [390, 170]];

function distance(x: number, y: number, a: number[], b: number[]) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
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
  const background = [22, 61, 49], foreground = [208, 237, 184];
  let offset = 0;
  for (let y = 0; y < size; y++) {
    rows[offset++] = 0;
    for (let x = 0; x < size; x++) {
      let coverage = 0;
      for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const px = (x + ox) * 512 / size, py = (y + oy) * 512 / size;
        const nearest = Math.min(...points.slice(0, -1).map((a, i) => distance(px, py, a, points[i + 1])));
        if (nearest <= 17.5) coverage++;
      }
      for (let c = 0; c < 3; c++) rows[offset++] = Math.round(background[c] + (foreground[c] - background[c]) * coverage / 4);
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
