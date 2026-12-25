import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { allergenLabel } from "@/lib/allergens/allergens";
import { recordedProduct } from "@/lib/inventory/listing";
import type { RecipientType } from "@/lib/accounts/input";
import { facts } from "./service";
import { audiencesFor, PUBLIC_PAGE_SIZE, type PublicOffer, type PublicOfferListing, type PublicOfferSearch } from "./public-offers";

/**
 * Live offers a charity or individual may see, across every restaurant. Only
 * what's needed to decide and collect leaves the server: no stock levels,
 * batch codes, suppliers, costs or internal identifiers besides the offer's.
 * Restaurants without a complete collection address are left out.
 */
export async function listPublicOffers(recipientType: RecipientType, search: PublicOfferSearch): Promise<PublicOfferListing> {
  return getDb().$transaction(async (tx) => {
    const at = new Date();
    const base = facts({ audiences: audiencesFor(recipientType) }, at);
    const where = Prisma.sql`
      FROM rows r
      JOIN redistribution_offers o ON o.id = r.id
      JOIN facts f ON f."planId" = o.plan_id
      -- The label this batch was matched to. "rows" already keeps offers without one out of AVAILABLE.
      JOIN product_allergen_checks c ON c.id = f.allergen_check_id AND c.organisation_id = o.organisation_id AND c.status = 'VERIFIED'
      JOIN inventory_batches b ON b.id = o.batch_id AND b.organisation_id = o.organisation_id AND b.restaurant_location_id = o.restaurant_location_id
      JOIN products pr ON pr.id = b.product_id AND pr.organisation_id = b.organisation_id
      JOIN restaurant_locations l ON l.id = o.restaurant_location_id AND l.organisation_id = o.organisation_id
      WHERE r.source = 'offer' AND r.status = 'AVAILABLE' AND l.archived_at IS NULL AND l.address_line1 IS NOT NULL
        AND (${search.mode} = 'all' OR o.mode::text = ${search.mode})
        AND strpos(lower(concat_ws(' ', b.product_snapshot->>'name', pr.name, pr.brand, l.name, l.town, l.postcode)), lower(${search.q})) > 0`;
    const [{ count }] = await tx.$queryRaw<{ count: bigint }[]>(Prisma.sql`${base} SELECT count(*) ${where}`);
    const total = Number(count), pages = Math.max(1, Math.ceil(total / PUBLIC_PAGE_SIZE)), page = Math.min(search.page, pages);
    // Soonest-closing first: those are the ones someone needs to act on.
    const keys = await tx.$queryRaw<{ id: string; contains: string[]; mayContain: string[]; details: string | null }[]>(Prisma.sql`${base} SELECT o.id, c.contains, c.may_contain AS "mayContain", c.details ${where} ORDER BY o.collection_end, o.id LIMIT ${PUBLIC_PAGE_SIZE} OFFSET ${(page - 1) * PUBLIC_PAGE_SIZE}`);
    const offers = await tx.redistributionOffer.findMany({
      where: { id: { in: keys.map((key) => key.id) } },
      select: {
        id: true, restaurantLocationId: true, organisationId: true, unit: true, quantity: true, mode: true, priceMinor: true, currency: true, collectionStart: true, collectionEnd: true, notes: true,
        plan: { select: { batch: { select: { dateType: true, printedExpiryDate: true, quantityPerContainer: true, productSnapshot: true, product: { select: { name: true, brand: true } }, storage: { select: { name: true } } } } } },
      },
    });
    const locations = await tx.restaurantLocation.findMany({
      where: { id: { in: [...new Set(offers.map((offer) => offer.restaurantLocationId))] } },
      select: { id: true, organisationId: true, name: true, timeZone: true, addressLine1: true, addressLine2: true, town: true, postcode: true, collectionPhone: true },
    });
    const byOffer = new Map(offers.map((offer) => [offer.id, offer]));
    const byLocation = new Map(locations.map((location) => [location.id, location]));
    const items = keys.flatMap((key): PublicOffer[] => {
      const offer = byOffer.get(key.id); const location = offer && byLocation.get(offer.restaurantLocationId);
      if (!offer || !location || location.organisationId !== offer.organisationId) return [];
      const batch = offer.plan.batch; const snapshot = recordedProduct(batch.productSnapshot);
      return [{
        id: offer.id, name: snapshot.name ?? batch.product.name, brand: snapshot.brand ?? batch.product.brand,
        quantity: offer.quantity.toFixed(), unit: offer.unit, quantityPerContainer: batch.quantityPerContainer?.toFixed() ?? null,
        mode: offer.mode, priceMinor: offer.priceMinor, currency: offer.currency,
        collectionStart: offer.collectionStart.toISOString(), collectionEnd: offer.collectionEnd.toISOString(), notes: offer.notes,
        dateType: batch.dateType, printedDate: batch.printedExpiryDate?.toISOString() ?? null,
        allergens: allergenLabel(key),
        storage: snapshot.storageInstructions ?? batch.storage?.name ?? null,
        restaurant: { name: location.name, timeZone: location.timeZone, addressLine1: location.addressLine1!, addressLine2: location.addressLine2, town: location.town!, postcode: location.postcode!, collectionPhone: location.collectionPhone },
      }];
    });
    return { items, total, pages, search: { ...search, page }, asOf: at.toISOString() };
  }, { isolationLevel: "RepeatableRead" });
}
