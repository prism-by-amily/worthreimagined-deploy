import "server-only";
import { redirect } from "next/navigation";
import { homeForAccess, type Area } from "@/lib/accounts/permissions";
import { activeContext, blockedByRole } from "./context";

/**
 * For pages: staff who open a manager page go to their own home, not a
 * misleading "choose a restaurant". Other problems are left to the page.
 * Kept apart from context.ts so API code never loads next/navigation.
 */
export async function guardPage(area: Area) {
  try { await activeContext(area); }
  catch (error) { if (blockedByRole(error)) redirect(homeForAccess("STAFF")); }
}
