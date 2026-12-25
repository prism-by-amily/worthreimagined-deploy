import assert from "node:assert/strict";
import { test } from "node:test";
import { accountChoice, homePath, parseAccountSetup, parseAddress, postcode } from "@/lib/accounts/input";
import { failedProvider, offeredProviders } from "@/lib/auth/social";
import { audiencesFor, offerAmount, offerDate, offerPrice, publicOfferHref, publicOfferSearch } from "@/lib/redistribution/public-offers";

const address = { addressLine1: "1 Market Street", town: "Leeds", postcode: "ls1 6dt" };

test("every account entry point routes by verification and saved account type", () => {
  assert.equal(homePath({ signedIn: false, verified: false, kind: null }), "/auth/sign-in");
  assert.equal(homePath({ signedIn: true, verified: false, kind: "ORGANISATION" }), "/auth/verify-email");
  assert.equal(homePath({ signedIn: true, verified: true, kind: null }), "/welcome");
  assert.equal(homePath({ signedIn: true, verified: true, kind: "ORGANISATION" }), "/dashboard");
  assert.equal(homePath({ signedIn: true, verified: true, kind: "RECIPIENT" }), "/offers");
});

test("the sign-up path in a URL is one of two values", () => {
  assert.equal(accountChoice("organisation"), "organisation");
  assert.equal(accountChoice(["recipient", "organisation"]), "recipient");
  for (const value of [undefined, "", "admin", "ORGANISATION", ["x"]]) assert.equal(accountChoice(value), null);
});

test("Apple sign-in stays hidden until a deployment turns it on", () => {
  assert.deepEqual(offeredProviders("true"), ["google", "apple"]);
  for (const value of [undefined, "", "false", "1", "TRUE"]) assert.deepEqual(offeredProviders(value), ["google"]);
});

test("a failed Google or Apple sign-in is recognised beside the service's own error", () => {
  assert.equal(failedProvider("google"), "google");
  assert.equal(failedProvider(["apple", "access_denied"]), "apple");
  assert.equal(failedProvider(["account_not_linked", "apple"]), "apple");
  for (const value of [undefined, "", "access_denied", "toString", ["constructor", "github"]]) assert.equal(failedProvider(value), null);
});

test("UK postcodes are normalised and anything else is refused", () => {
  assert.equal(postcode("sw1a1aa"), "SW1A 1AA");
  assert.equal(postcode(" LS1   6DT "), "LS1 6DT");
  assert.equal(postcode("m1 1ae"), "M1 1AE");
  for (const value of ["", "12345", "SW1A", "SW1A 1AAA", "<script>", 12345]) assert.throws(() => postcode(value), (error: { status: number }) => error.status === 422);
});

test("a collection address is complete; phone and line 2 are optional", () => {
  assert.deepEqual(parseAddress(address), { addressLine1: "1 Market Street", addressLine2: null, town: "Leeds", postcode: "LS1 6DT", collectionPhone: null });
  assert.equal(parseAddress({ ...address, collectionPhone: "+44 113 496 0000" }).collectionPhone, "+44 113 496 0000");
  assert.throws(() => parseAddress({ ...address, town: "" }));
  assert.throws(() => parseAddress({ ...address, collectionPhone: "call me" }));
  assert.throws(() => parseAddress({ ...address, organisationId: "x" }), /Unexpected/);
});

test("organisation set-up needs names and an address, and accepts nothing that identifies a user", () => {
  const setup = parseAccountSetup({ kind: "ORGANISATION", organisationName: " Green Plate Ltd ", restaurantName: "Green Plate Leeds", ...address });
  assert.deepEqual(setup, { kind: "ORGANISATION", organisationName: "Green Plate Ltd", restaurantName: "Green Plate Leeds", addressLine1: "1 Market Street", addressLine2: null, town: "Leeds", postcode: "LS1 6DT", collectionPhone: null });
  assert.throws(() => parseAccountSetup({ kind: "ORGANISATION", organisationName: "G", restaurantName: "R", ...address }));
  assert.throws(() => parseAccountSetup({ kind: "ORGANISATION", organisationName: "Green Plate", restaurantName: "Leeds" }));
  assert.throws(() => parseAccountSetup({ kind: "ORGANISATION", organisationName: "Green Plate", restaurantName: "Leeds", ...address, userId: "someone-else" }), /Unexpected/);
  assert.throws(() => parseAccountSetup({ kind: "ADMIN" }));
});

test("charities give a name; individuals give no charity details", () => {
  assert.deepEqual(parseAccountSetup({ kind: "RECIPIENT", recipientType: "INDIVIDUAL" }), { kind: "RECIPIENT", recipientType: "INDIVIDUAL", charityName: null, charityNumber: null });
  assert.deepEqual(parseAccountSetup({ kind: "RECIPIENT", recipientType: "CHARITY", charityName: "Leeds Food Aid", charityNumber: "sc012345" }), { kind: "RECIPIENT", recipientType: "CHARITY", charityName: "Leeds Food Aid", charityNumber: "SC012345" });
  assert.equal((parseAccountSetup({ kind: "RECIPIENT", recipientType: "CHARITY", charityName: "Leeds Food Aid" }) as { charityNumber: string | null }).charityNumber, null);
  assert.throws(() => parseAccountSetup({ kind: "RECIPIENT", recipientType: "CHARITY" }));
  assert.throws(() => parseAccountSetup({ kind: "RECIPIENT", recipientType: "INDIVIDUAL", charityName: "Not a charity" }));
  assert.throws(() => parseAccountSetup({ kind: "RECIPIENT", recipientType: "CHARITY", charityName: "Leeds Food Aid", charityNumber: "12;DROP" }));
});

test("recipients see offers for everyone plus their own group only", () => {
  assert.deepEqual(audiencesFor("CHARITY"), ["EVERYONE", "CHARITIES"]);
  assert.deepEqual(audiencesFor("INDIVIDUAL"), ["EVERYONE", "INDIVIDUALS"]);
});

test("the available food search round-trips through its URL", () => {
  const search = publicOfferSearch({ q: "  bread ", mode: "DONATION", page: "3" });
  assert.deepEqual(search, { q: "bread", mode: "DONATION", page: 3 });
  assert.equal(publicOfferHref(search), "/offers?q=bread&mode=DONATION");
  assert.equal(publicOfferHref(search, { page: 2 }), "/offers?q=bread&mode=DONATION&page=2");
  assert.deepEqual(publicOfferSearch({ mode: "FREE", page: "0" }), { q: "", mode: "all", page: 1 });
});

test("offer amounts, prices and dates read the way a recipient expects", () => {
  assert.equal(offerAmount({ quantity: "6000", unit: "ML", quantityPerContainer: "1000" }), "6 × 1 l");
  assert.equal(offerAmount({ quantity: "2500", unit: "G", quantityPerContainer: null }), "2.5 kg");
  assert.equal(offerAmount({ quantity: "1", unit: "EACH", quantityPerContainer: null }), "1 piece");
  assert.equal(offerAmount({ quantity: "12", unit: "EACH", quantityPerContainer: null }), "12 pieces");
  assert.equal(offerPrice({ mode: "DONATION", priceMinor: 0, currency: "GBP", unit: "G" }), "Free");
  // Restaurants price sales per kg, litre or piece, so the unit is part of the price.
  assert.equal(offerPrice({ mode: "SALE", priceMinor: 250, currency: "GBP", unit: "G" }), "£2.50 per kg");
  assert.equal(offerPrice({ mode: "SALE", priceMinor: 120, currency: "GBP", unit: "ML" }), "£1.20 per l");
  assert.equal(offerPrice({ mode: "SALE", priceMinor: 50, currency: "GBP", unit: "EACH" }), "£0.50 per piece");
  // Calendar dates never shift with time zones; use-by and best-before keep their names.
  assert.equal(offerDate({ dateType: "USE_BY", printedDate: "2026-12-24T00:00:00.000Z" }), "Use by 24 Dec 2026");
  assert.equal(offerDate({ dateType: "BEST_BEFORE", printedDate: "2026-12-24" }), "Best before 24 Dec 2026");
  assert.equal(offerDate({ dateType: "UNKNOWN", printedDate: null }), "Date not verified");
  assert.equal(offerDate({ dateType: "NOT_APPLICABLE", printedDate: null }), "No printed date");
});
