import type { BatchInput } from "./types";
import { stockDate } from "./listing";

const containerPath = /^\/inventory\/containers\/[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

export function containerHref(id: string) { return `/inventory/containers/${id}`; }

// Accept only the QR destination we support, never arbitrary return URLs.
export function containerReturnTo(value: unknown): string | null {
  return typeof value === "string" && containerPath.test(value) ? value : null;
}

export function labelAppUrl(value: string | undefined): { url: string; error?: never } | { url?: never; error: string } {
  const error = "Set WORTH_APP_URL to this app’s phone-reachable HTTPS origin. Phone sign-in requires HTTPS, and localhost labels cannot be used on a phone.";
  if (!value?.trim()) return { error };
  try {
    const url = new URL(value.trim());
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/" || url.origin.length > 200
      || /(^|\.)localhost$/.test(host) || /^127\./.test(host) || /^0\./.test(host)
      || ["[::1]", "[::]"].includes(host) || host.startsWith("[::ffff:")
      || /\.(invalid|example|test)$/.test(host) || /(^|\.)example\.(com|net|org)$/.test(host)) return { error };
    return { url: url.origin };
  } catch { return { error }; }
}

export function printedExpiryLabel(dateType: BatchInput["dateType"], date: string | null): string {
  if (dateType === "NOT_APPLICABLE") return "Printed expiry: not applicable";
  if (dateType === "UNKNOWN" || !date) return "Printed expiry: not recorded";
  return `${dateType === "USE_BY" ? "Use by" : "Best before"}: ${stockDate(date, "UTC")}`;
}
