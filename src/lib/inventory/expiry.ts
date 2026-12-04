import { Temporal } from "@js-temporal/polyfill";
import type { BatchInput } from "./types";

export const EXPIRY_WARNING_DAYS = 10;
export type ExpiryNotice = { days: number; label: string; tone: "soon" | "urgent" | "expired" | "overdue" };

export function expiryNotice(dateType: BatchInput["dateType"], printedDate: string | null, asOf: string, timeZone: string): ExpiryNotice | null {
  if (!printedDate || (dateType !== "USE_BY" && dateType !== "BEST_BEFORE")) return null;
  try {
    const today = Temporal.Instant.from(asOf).toZonedDateTimeISO(timeZone).toPlainDate();
    const date = Temporal.PlainDate.from(printedDate.slice(0, 10));
    // Calendar days keep the countdown correct across midnight and DST changes.
    const days = today.until(date, { largestUnit: "days" }).days;
    if (days > EXPIRY_WARNING_DAYS) return null;
    const count = Math.abs(days);
    const duration = `${count} ${count === 1 ? "day" : "days"}`;
    const useBy = dateType === "USE_BY";
    if (days < 0) return { days, label: `${useBy ? "Expired" : "Best before passed"} ${duration} ago`, tone: useBy ? "expired" : "overdue" };
    return {
      days,
      label: days === 0 ? useBy ? "Expires today" : "Best before today" : `${useBy ? "Expires" : "Best before"} in ${duration}`,
      tone: days <= 3 ? "urgent" : "soon",
    };
  } catch {
    // Missing/unverified dates retain their existing verification message.
    return null;
  }
}

export function expiryWindowEnd(asOf: string, timeZone: string): Date {
  const date = Temporal.Instant.from(asOf).toZonedDateTimeISO(timeZone).toPlainDate()
    .add({ days: EXPIRY_WARNING_DAYS + 1 });
  // Include the whole printed date ten calendar days from today.
  return new Date(Number(date.toZonedDateTime(timeZone).epochMilliseconds));
}
