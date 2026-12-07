import jsQR from "jsqr";

// Decode the rendered SVG through an independent QR reader. This verifies the
// symbol and its quiet zone, rather than inspecting the encoder's input.
export function decodeQrSvg(svg: string): string | undefined {
  const size = Number(svg.match(/viewBox="0 0 (\d+) \d+"/)?.[1]);
  if (!size) throw new Error("QR viewBox missing");
  const scale = 5, width = size * scale;
  const pixels = new Uint8ClampedArray(width * width * 4).fill(255);
  for (const match of svg.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
    for (let y = Number(match[2]) * scale; y < (Number(match[2]) + 1) * scale; y++) {
      for (let x = Number(match[1]) * scale; x < (Number(match[1]) + 1) * scale; x++) {
        const offset = (y * width + x) * 4;
        pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = 0;
      }
    }
  }
  return jsQR(pixels, width, width)?.data;
}
