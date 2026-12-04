import { Temporal } from "@js-temporal/polyfill";
import { InventoryError } from "./errors";

export function printedDeadline(date: string | null, timeZone: string): Date | null {
  if (!date) return null;
  try {
    // An exclusive cutoff at the next local midnight; never a fixed UTC offset.
    const next = Temporal.PlainDate.from(date).add({ days: 1 }).toZonedDateTime(timeZone);
    return new Date(Number(next.epochMilliseconds));
  } catch { throw new InventoryError(422, "Enter a valid printed calendar date."); }
}

export function localReceivedAt(value: string, timeZone: string): string {
  try {
    return Temporal.PlainDateTime.from(value).toZonedDateTime(timeZone, { disambiguation: "reject" }).toInstant().toString();
  } catch { throw new InventoryError(422, "This local time is ambiguous or does not exist. Choose an unambiguous received time."); }
}

export function localNow(timeZone: string) {
  return Temporal.Now.zonedDateTimeISO(timeZone).toPlainDateTime().toString({ smallestUnit: "minute" });
}
