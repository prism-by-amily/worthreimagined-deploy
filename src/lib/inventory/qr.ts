import QRCode from "qrcode";

export function qrSymbol(url: string) {
  const { modules } = QRCode.create(url, { errorCorrectionLevel: "M" });
  // A four-module white quiet zone is included in the SVG itself, so it
  // survives printing with background graphics disabled.
  const size = modules.size + 8;
  let path = "";
  for (let y = 0; y < modules.size; y++) {
    for (let x = 0; x < modules.size; x++) {
      if (modules.get(y, x)) path += `M${x + 4} ${y + 4}h1v1h-1z`;
    }
  }
  return { size, path };
}
