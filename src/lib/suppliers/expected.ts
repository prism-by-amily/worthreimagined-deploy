import { Temporal } from "@js-temporal/polyfill";
import { InventoryError } from "@/lib/inventory/errors";
import { choice, object, text, uuid } from "@/lib/inventory/validation";

/** A delivery a manager is expecting and nobody has registered yet. */
export type ExpectedDelivery = { id: string; supplierId: string; supplier: string; expectedAt: string; revision: number };

/** Someone may add a delivery as it pulls up, or have a clock that is slightly out. */
const LATE_MS = 5 * 60_000;
/** Further ahead than this is almost certainly a mistyped year. */
const FURTHEST_MS = 366 * 86_400_000;
export function checkExpectedTime(expectedAt: string, now: Date) {
  const ahead = Date.parse(expectedAt) - now.getTime();
  if (ahead < -LATE_MS) throw new InventoryError(422, "That time has already passed. Choose when the delivery is due.");
  if (ahead > FURTHEST_MS) throw new InventoryError(422, "Choose a date within the next year.");
}
function instant(value: unknown) {
  const time = text(value, "delivery time", 50);
  if (!time) throw new InventoryError(422, "Choose the date and time.");
  try { return new Date(Number(Temporal.Instant.from(time).epochMilliseconds)).toISOString(); }
  catch { throw new InventoryError(422, "Choose the date and time."); }
}

export type NewExpectedDelivery = { expectedLocationId: string; requestKey: string; supplierId: string; expectedAt: string };
export function parseNewExpected(value: unknown): NewExpectedDelivery {
  const v = object(value, ["expectedLocationId", "requestKey", "supplierId", "expectedAt"]);
  return { expectedLocationId: uuid(v.expectedLocationId, "restaurant"), requestKey: uuid(v.requestKey, "request"), supplierId: uuid(v.supplierId, "supplier"), expectedAt: instant(v.expectedAt) };
}

/** `ARRIVED` is for a delivery that was registered without saying which expected one it was. */
export type ExpectedUpdate = { expectedLocationId: string; expectedRevision: number } & ({ action: "EDIT"; supplierId: string; expectedAt: string } | { action: "ARRIVED" } | { action: "CANCEL" });
export function parseExpectedUpdate(value: unknown): ExpectedUpdate {
  const v = object(value, ["action", "expectedLocationId", "expectedRevision", "supplierId", "expectedAt"]);
  if (!Number.isSafeInteger(v.expectedRevision) || Number(v.expectedRevision) < 1) throw new InventoryError(422, "Reload this delivery before saving.");
  const base = { expectedLocationId: uuid(v.expectedLocationId, "restaurant"), expectedRevision: Number(v.expectedRevision) };
  const action = choice(v.action, ["EDIT", "ARRIVED", "CANCEL"] as const, "what to save");
  return action === "EDIT" ? { ...base, action, supplierId: uuid(v.supplierId, "supplier"), expectedAt: instant(v.expectedAt) } : { ...base, action };
}

const zoned = (value: string, timeZone: string) => Temporal.Instant.from(value).toZonedDateTimeISO(timeZone);
/** The date and time in the restaurant, as form inputs want them. */
export function expectedInputs(expectedAt: string, timeZone: string) {
  const local = zoned(expectedAt, timeZone);
  return { date: local.toPlainDate().toString(), time: local.toPlainTime().toString({ smallestUnit: "minute" }) };
}
/** When it is due, in the restaurant's own days. "Late" only means nobody has registered it: the food may already be here. */
export function dueWords(expectedAt: string, timeZone: string, now: string) {
  const due = zoned(expectedAt, timeZone), today = zoned(now, timeZone).toPlainDate(), days = today.until(due.toPlainDate()).days;
  const sameYear = due.year === today.year;
  const day = days === 0 ? "Today" : days === 1 ? "Tomorrow" : days === -1 ? "Yesterday"
    : new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }), timeZone }).format(new Date(expectedAt));
  return { text: `${day}, ${due.toPlainTime().toString({ smallestUnit: "minute" })}`, late: Date.parse(expectedAt) < Date.parse(now) };
}
/** The one delivery this supplier was due to make on the day the food was received. With none or several, a person decides. */
export function suggestedExpected(open: ExpectedDelivery[], receivedOn: string, timeZone: string) {
  const sameDay = open.filter((delivery) => expectedInputs(delivery.expectedAt, timeZone).date === receivedOn);
  return sameDay.length === 1 ? sameDay[0] : null;
}
