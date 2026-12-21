import { InventoryError } from "@/lib/inventory/errors";
import { choice, object, text } from "@/lib/inventory/validation";

export type AccountKind = "ORGANISATION" | "RECIPIENT";
export type RecipientType = "INDIVIDUAL" | "CHARITY";
/** The sign-up path in URLs: `?as=organisation` or `?as=recipient`. */
export type AccountChoice = "organisation" | "recipient";

export type CollectionAddress = { addressLine1: string; addressLine2: string | null; town: string; postcode: string; collectionPhone: string | null };
export type OrganisationSetup = { kind: "ORGANISATION"; organisationName: string; restaurantName: string } & CollectionAddress;
export type RecipientSetup = { kind: "RECIPIENT"; recipientType: RecipientType; charityName: string | null; charityNumber: string | null };
export type AccountSetup = OrganisationSetup | RecipientSetup;

export function accountChoice(value: unknown): AccountChoice | null {
  const first = Array.isArray(value) ? value[0] : value;
  return first === "organisation" || first === "recipient" ? first : null;
}

const UK_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/;
/** Upper-case, single-spaced UK postcode ("sw1a1aa" → "SW1A 1AA"). */
export function postcode(input: unknown): string {
  const compact = typeof input === "string" ? input.replace(/\s+/g, "").toUpperCase() : "";
  if (!UK_POSTCODE.test(compact)) throw new InventoryError(422, "Check the postcode.", { postcode: "Enter a full UK postcode, for example SW1A 1AA." });
  return `${compact.slice(0, -3)} ${compact.slice(-3)}`;
}

function phone(input: unknown): string | null {
  const value = text(input, "collection phone", 20);
  if (value !== null && !/^\+?[\d ()-]{7,20}$/.test(value)) throw new InventoryError(422, "Check the collection phone number.", { collectionPhone: "Use digits, spaces and an optional leading +." });
  return value;
}

export function parseAddress(input: unknown): CollectionAddress {
  const v = object(input, ["addressLine1", "addressLine2", "town", "postcode", "collectionPhone"]);
  return {
    addressLine1: text(v.addressLine1, "address", 120, true)!,
    addressLine2: text(v.addressLine2, "address line 2", 120),
    town: text(v.town, "town or city", 80, true)!,
    postcode: postcode(v.postcode),
    collectionPhone: phone(v.collectionPhone),
  };
}

/** Never trusted for identity: the server attaches the setup to the session's user. */
export function parseAccountSetup(input: unknown): AccountSetup {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new InventoryError(400, "Expected an object.");
  const kind = choice((input as Record<string, unknown>).kind, ["ORGANISATION", "RECIPIENT"] as const, "an account type");
  if (kind === "ORGANISATION") {
    const v = object(input, ["kind", "organisationName", "restaurantName", "addressLine1", "addressLine2", "town", "postcode", "collectionPhone"]);
    const organisationName = text(v.organisationName, "organisation name", 100, true)!;
    const restaurantName = text(v.restaurantName, "restaurant name", 100, true)!;
    if (organisationName.length < 2) throw new InventoryError(422, "Use an organisation name of at least 2 characters.", { organisationName: "Use at least 2 characters." });
    const address = parseAddress({ addressLine1: v.addressLine1, addressLine2: v.addressLine2, town: v.town, postcode: v.postcode, collectionPhone: v.collectionPhone });
    return { kind, organisationName, restaurantName, ...address };
  }
  const v = object(input, ["kind", "recipientType", "charityName", "charityNumber"]);
  const recipientType = choice(v.recipientType, ["INDIVIDUAL", "CHARITY"] as const, "individual or charity");
  if (recipientType === "INDIVIDUAL") {
    if (v.charityName || v.charityNumber) throw new InventoryError(422, "Charity details only apply to charities.");
    return { kind, recipientType, charityName: null, charityNumber: null };
  }
  const charityName = text(v.charityName, "charity name", 150, true)!;
  if (charityName.length < 2) throw new InventoryError(422, "Use a charity name of at least 2 characters.", { charityName: "Use at least 2 characters." });
  const charityNumber = text(v.charityNumber, "charity number", 20);
  if (charityNumber !== null && !/^[A-Za-z0-9 -]+$/.test(charityNumber)) throw new InventoryError(422, "Check the charity number.", { charityNumber: "Use letters, numbers, spaces or hyphens." });
  return { kind, recipientType, charityName, charityNumber: charityNumber?.toUpperCase() ?? null };
}

export type AccountState = { signedIn: boolean; verified: boolean; kind: AccountKind | null };
/** Where a signed-in person belongs. Every account entry point redirects through this. */
export function homePath(state: AccountState): string {
  if (!state.signedIn) return "/auth/sign-in";
  if (!state.verified) return "/auth/verify-email";
  if (state.kind === "ORGANISATION") return "/dashboard";
  if (state.kind === "RECIPIENT") return "/offers";
  return "/welcome";
}
