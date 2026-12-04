import type { Money } from "./types";

export function formatCount(count: number): string {
  if (!Number.isSafeInteger(count) || count < 0) throw new Error("Invalid inventory count");
  return new Intl.NumberFormat("en-GB").format(count);
}

export function formatMoney({ minorUnits, currency }: Money): string {
  if (!/^\d+$/.test(minorUnits) || !/^[A-Z]{3}$/.test(currency)) throw new Error("Invalid inventory value");
  const formatter = new Intl.NumberFormat("en-GB", { style: "currency", currency });
  const digits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  const scale = BigInt(10) ** BigInt(digits);
  const amount = BigInt(minorUnits);
  const fraction = (amount % scale).toString().padStart(digits, "0");
  const whole = amount / scale;
  // Use BigInt parts so large values never pass through a lossy Number conversion.
  return formatter.formatToParts(whole).map((part) => part.type === "fraction" ? fraction : part.value).join("");
}
