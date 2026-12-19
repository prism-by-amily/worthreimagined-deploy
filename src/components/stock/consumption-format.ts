import { Decimal } from "@/lib/inventory/quantities";
import { stockQuantity } from "@/lib/inventory/listing";
import type { Unit } from "@/lib/inventory/types";

export function amount(value: string | null, unit: string) {
  if (value === null) return "—";
  const quantity = new Decimal(value);
  return `${quantity.isNegative() ? "−" : ""}${stockQuantity(quantity.abs().toFixed(), unit as Unit)}`;
}

// Outlooks are estimates: avoid implying precision below 0.01 kg/l. Shortages
// of individual pieces round up; a fractional piece cannot cover that shortfall.
export function outlookAmount(value: string, unit: string) {
  const quantity = new Decimal(value);
  const scale = unit === "G" || unit === "ML" ? 1000 : 1;
  const displayUnit = unit === "G" ? "KG" : unit === "ML" ? "L" : unit;
  const magnitude = quantity.abs().div(scale);
  const rounded = unit === "EACH" ? quantity.lt(0) ? magnitude.ceil() : magnitude.floor() : magnitude.toDecimalPlaces(2);
  const sign = quantity.lt(0) ? "−" : "";
  return `${sign}${!magnitude.isZero() && rounded.isZero() ? "< " : ""}${amount(!magnitude.isZero() && rounded.isZero() ? unit === "EACH" ? "1" : "0.01" : rounded.toFixed(), displayUnit)}`;
}

export function shortDate(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone }).format(new Date(value));
}

export function observedTime(days: number) {
  const seconds = Math.max(1, Math.round(days * 86400));
  const [value, unit] = seconds < 60 ? [seconds, "second"] : seconds < 3600 ? [Number((seconds / 60).toFixed(1)), "minute"] : seconds < 86400 ? [Number((seconds / 3600).toFixed(1)), "hour"] : [Number((seconds / 86400).toFixed(1)), "day"];
  return `${value} ${unit}${value === 1 ? "" : "s"}`;
}

export function periodLabel(start: string, end: string, timeZone: string) {
  const year = new Intl.DateTimeFormat("en-GB", { year: "numeric", timeZone });
  if (year.format(new Date(start)) !== year.format(new Date(end))) {
    const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "2-digit", timeZone });
    return `${date.format(new Date(start))} – ${date.format(new Date(end))}`;
  }
  const first = shortDate(start, timeZone), last = shortDate(end, timeZone);
  return first === last ? first : `${first} – ${last}`;
}
