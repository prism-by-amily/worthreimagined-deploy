import { Decimal } from "./quantities";
import type { OpeningRuleInput } from "./types";

export type OpeningDurationUnit = "HOURS" | "DAYS";
export function openingHours(value: string, unit: OpeningDurationUnit): string | null {
  if (!value.trim()) return null;
  return new Decimal(value).mul(unit === "DAYS" ? 24 : 1).toFixed();
}
export function openingDurationUnit(hours: string | null): OpeningDurationUnit {
  return hours && new Decimal(hours).gt(0) && new Decimal(hours).mod(24).eq(0) ? "DAYS" : "HOURS";
}
export function openingDurationValue(hours: string | null, unit: OpeningDurationUnit): string {
  return hours === null ? "" : new Decimal(hours).div(unit === "DAYS" ? 24 : 1).toFixed();
}
export function openingDurationLabel(hours: string | null): string {
  if (!hours) return "Unknown";
  const unit = openingDurationUnit(hours);
  const value = openingDurationValue(hours, unit);
  return `${value} ${unit === "DAYS" ? value === "1" ? "day" : "days" : value === "1" ? "hour" : "hours"}`;
}
export function openingRuleComplete(rule: Partial<OpeningRuleInput>): boolean {
  return Boolean(rule.openingRuleVerification === "VERIFIED" && rule.openingLifeHours && rule.manufacturerOpeningInstructions?.trim() && rule.afterOpeningStorageType && rule.openingRuleEvidence?.trim());
}
