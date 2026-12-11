import { Temporal } from "@js-temporal/polyfill";
import { Decimal } from "@/lib/inventory/quantities";
import { InventoryError } from "@/lib/inventory/errors";
import { uuid } from "@/lib/inventory/validation";
import type { BatchInput } from "@/lib/inventory/types";
import { printedDateStatus } from "./presentation";

export const actionKinds = [
  { value: "USE_FIRST", label: "Use first" }, { value: "REDISTRIBUTE", label: "Plan redistribution" },
  { value: "TRANSFER", label: "Plan a transfer" }, { value: "PREPARE", label: "Plan preparation" },
  { value: "FREEZE", label: "Plan freezing" }, { value: "REVIEW", label: "Arrange a review" },
  { value: "DISPOSE", label: "Plan disposal" },
] as const;
export const actionStatuses = [
  { value: "PLANNED", label: "Planned" }, { value: "IN_PROGRESS", label: "In progress" },
  { value: "COMPLETED", label: "Completed" }, { value: "CANCELLED", label: "Cancelled" },
] as const;
export type ActionKind = typeof actionKinds[number]["value"];
export type ActionStatus = typeof actionStatuses[number]["value"];
export type ActionInput = { expectedLocationId: string; expectedRevision: number; requestKey: string; kind: ActionKind; status: ActionStatus; quantity: string; dueAt: string; notes: string };
export type ActionView = { id: string; kind: ActionKind; status: ActionStatus; quantity: string; dueAt: string; notes: string; revision: number; updatedAt: string };
export const actionLabel = (kind: ActionKind) => actionKinds.find((item) => item.value === kind)!.label;
export const actionStatusLabel = (status: ActionStatus) => actionStatuses.find((item) => item.value === status)!.label;
export const closedAction = (status: ActionStatus) => status === "COMPLETED" || status === "CANCELLED";

export function parseActionInput(value: unknown): ActionInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new InventoryError(422, "Enter an action plan.");
  const v = value as Record<string, unknown>;
  const keys = ["expectedLocationId", "expectedRevision", "requestKey", "kind", "status", "quantity", "dueAt", "notes"];
  if (Object.keys(v).some((key) => !keys.includes(key))) throw new InventoryError(422, "Unexpected action fields.");
  if (!actionKinds.some((item) => item.value === v.kind) || !actionStatuses.some((item) => item.value === v.status)) throw new InventoryError(422, "Choose a valid action and status.");
  if (!Number.isSafeInteger(v.expectedRevision) || Number(v.expectedRevision) < 0) throw new InventoryError(422, "Reload this plan before saving.");
  if (typeof v.quantity !== "string" || !/^\d+(?:\.\d{1,6})?$/.test(v.quantity) || !new Decimal(v.quantity).gt(0) || new Decimal(v.quantity).gte("100000000000000")) throw new InventoryError(422, "Enter a positive quantity with at most six decimal places.");
  if (typeof v.notes !== "string" || v.notes.trim().length < 3 || v.notes.trim().length > 1000) throw new InventoryError(422, "Add a note between 3 and 1,000 characters with the next steps or outcome.");
  let dueAt: string;
  try { dueAt = Temporal.Instant.from(String(v.dueAt)).toString(); } catch { throw new InventoryError(422, "Enter a valid action deadline."); }
  return { expectedLocationId: uuid(v.expectedLocationId, "restaurant"), requestKey: uuid(v.requestKey, "request"), expectedRevision: Number(v.expectedRevision), kind: v.kind as ActionKind, status: v.status as ActionStatus, quantity: new Decimal(v.quantity).toFixed(), dueAt, notes: v.notes.trim() };
}

export function validateActionPlan(input: ActionInput, stock: {
  dateType: BatchInput["dateType"]; printedDate: string | null; printedDeadlineAt: string | null;
  remaining: string; eligible: string; unit: string; timeZone: string;
}, now: string, previous: ActionView | null) {
  if (input.expectedRevision !== (previous?.revision ?? 0)) throw new InventoryError(409, "This plan changed. Reload it before saving.");
  if (!previous && input.status !== "PLANNED") throw new InventoryError(422, "Create a planned action first.");
  if (previous && closedAction(previous.status) && input.status !== "PLANNED") throw new InventoryError(422, "Start a new plan to act on this stock again.");
  if (closedAction(input.status)) {
    if (!previous || input.kind !== previous.kind || !new Decimal(input.quantity).eq(previous.quantity) || Temporal.Instant.compare(input.dueAt, previous.dueAt) !== 0) throw new InventoryError(422, "Keep the existing action, quantity and deadline when closing a plan.");
    return;
  }
  if (Temporal.Instant.compare(input.dueAt, now) <= 0) throw new InventoryError(422, "Choose a future deadline for this action.");
  if (stock.unit === "EACH" && !new Decimal(input.quantity).isInteger()) throw new InventoryError(422, "Use a whole number of pieces.");
  const reviewOnly = input.kind === "REVIEW" || input.kind === "DISPOSE";
  const available = reviewOnly ? stock.remaining : stock.eligible;
  if (new Decimal(input.quantity).gt(available)) throw new InventoryError(409, reviewOnly ? "The quantity exceeds recorded remaining stock. Refresh and check the shelf." : "The quantity exceeds accepted, unopened stock. Held or opened stock needs separate review.");
  const date = printedDateStatus(stock.dateType, stock.printedDate, now, stock.timeZone);
  if (date.tone === "expired" && input.kind !== "DISPOSE") throw new InventoryError(422, "Past-use-by stock can only be planned for disposal.");
  if (!reviewOnly && (date.tone === "unknown" || date.tone === "review")) throw new InventoryError(422, "Arrange a date or quality review before planning use, transfer or redistribution.");
  if (!reviewOnly && stock.printedDeadlineAt && Temporal.Instant.compare(input.dueAt, stock.printedDeadlineAt) >= 0) throw new InventoryError(422, "Complete this action before the printed date ends.");
}
