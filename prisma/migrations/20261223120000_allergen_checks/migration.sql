-- Allergen checks. A manager records what a product's label says, using the 14
-- allergens UK law names, and which batches in stock carry that label. Nothing
-- is edited: a new check replaces the last one, and the history stays.

CREATE TYPE "AllergenCheckStatus" AS ENUM ('VERIFIED', 'ON_HOLD');

-- details_revision only moves when the allergens change or a hold ends, so
-- checking an unchanged label again doesn't undo other restaurants' batches.
CREATE TABLE "product_allergen_checks" (
  "id" UUID NOT NULL,
  "organisation_id" UUID NOT NULL,
  "restaurant_location_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "revision" INTEGER NOT NULL,
  "details_revision" INTEGER NOT NULL,
  "status" "AllergenCheckStatus" NOT NULL,
  "contains" TEXT[] NOT NULL,
  "may_contain" TEXT[] NOT NULL,
  "details" VARCHAR(500),
  "evidence" VARCHAR(1000) NOT NULL,
  "request_key" UUID NOT NULL,
  "payload_hash" CHAR(64) NOT NULL,
  "recorded_by" TEXT NOT NULL,
  "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "product_allergen_checks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "product_allergen_checks_product_id_organisation_id_fkey" FOREIGN KEY ("product_id", "organisation_id") REFERENCES "products"("id", "organisation_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "product_allergen_checks_location_fkey" FOREIGN KEY ("restaurant_location_id", "organisation_id") REFERENCES "restaurant_locations"("id", "organisation_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "allergen_check_revisions" CHECK (revision > 0 AND details_revision > 0 AND details_revision <= revision),
  CONSTRAINT "allergen_check_evidence" CHECK (length(btrim(evidence)) >= 3),
  CONSTRAINT "allergen_check_known" CHECK (
    contains <@ ARRAY['CELERY','GLUTEN','CRUSTACEANS','EGGS','FISH','LUPIN','MILK','MOLLUSCS','MUSTARD','NUTS','PEANUTS','SESAME','SOYA','SULPHITES']
    AND may_contain <@ ARRAY['CELERY','GLUTEN','CRUSTACEANS','EGGS','FISH','LUPIN','MILK','MOLLUSCS','MUSTARD','NUTS','PEANUTS','SESAME','SOYA','SULPHITES']
    AND NOT contains && may_contain
  ),
  -- UK labels must name the cereal and the nut, so a record without them is incomplete.
  CONSTRAINT "allergen_check_named" CHECK (NOT contains && ARRAY['GLUTEN','NUTS'] OR nullif(btrim(details), '') IS NOT NULL),
  -- A hold says nothing about allergens, so it can't be read as "none".
  CONSTRAINT "allergen_check_hold" CHECK (status <> 'ON_HOLD' OR (cardinality(contains) = 0 AND cardinality(may_contain) = 0 AND details IS NULL))
);
CREATE UNIQUE INDEX "product_allergen_checks_id_product_id_organisation_id_key" ON "product_allergen_checks"("id", "product_id", "organisation_id");
CREATE UNIQUE INDEX "product_allergen_checks_product_id_revision_key" ON "product_allergen_checks"("product_id", "revision");
CREATE UNIQUE INDEX "product_allergen_checks_organisation_id_request_key_key" ON "product_allergen_checks"("organisation_id", "request_key");

-- Which check a batch's own label matches. The latest row counts, and only while
-- its details_revision is still the product's. No check_id means "not confirmed".
CREATE TABLE "batch_allergen_checks" (
  "id" BIGSERIAL NOT NULL,
  "organisation_id" UUID NOT NULL,
  "restaurant_location_id" UUID NOT NULL,
  "batch_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "check_id" UUID,
  "details_revision" INTEGER NOT NULL,
  "recorded_by" TEXT NOT NULL,
  "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "batch_allergen_checks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "batch_allergen_checks_batch_fkey" FOREIGN KEY ("batch_id", "organisation_id", "restaurant_location_id") REFERENCES "inventory_batches"("id", "organisation_id", "restaurant_location_id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "batch_allergen_checks_check_fkey" FOREIGN KEY ("check_id", "product_id", "organisation_id") REFERENCES "product_allergen_checks"("id", "product_id", "organisation_id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "batch_allergen_checks_batch_id_id_idx" ON "batch_allergen_checks"("batch_id", "id" DESC);

CREATE FUNCTION guard_batch_allergen_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE latest RECORD;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM inventory_batches WHERE id = NEW.batch_id AND product_id = NEW.product_id) THEN
    RAISE EXCEPTION 'An allergen check must be for the batch''s own product';
  END IF;
  SELECT status, details_revision INTO latest FROM product_allergen_checks
    WHERE product_id = NEW.product_id ORDER BY revision DESC LIMIT 1;
  IF NOT FOUND OR latest.status <> 'VERIFIED' OR latest.details_revision <> NEW.details_revision THEN
    RAISE EXCEPTION 'A batch can only be confirmed against the product''s current allergen check';
  END IF;
  IF NEW.check_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM product_allergen_checks WHERE id = NEW.check_id AND status = 'VERIFIED') THEN
    RAISE EXCEPTION 'A batch cannot be confirmed against a hold';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER batch_allergen_checks_guard
  BEFORE INSERT ON "batch_allergen_checks"
  FOR EACH ROW EXECUTE FUNCTION guard_batch_allergen_check();

CREATE FUNCTION reject_allergen_check_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Allergen check history is append-only';
END;
$$;
CREATE TRIGGER product_allergen_checks_append_only
  BEFORE UPDATE OR DELETE ON "product_allergen_checks"
  FOR EACH ROW EXECUTE FUNCTION reject_allergen_check_change();
CREATE TRIGGER batch_allergen_checks_append_only
  BEFORE UPDATE OR DELETE ON "batch_allergen_checks"
  FOR EACH ROW EXECUTE FUNCTION reject_allergen_check_change();

-- Older "verified" flags covered free text, not the 14 allergens, and named no
-- batches. The text stays as a reference for the first real check. Delivery
-- snapshots on existing batches are unchanged.
UPDATE "products" SET "allergen_verification" = 'UNVERIFIED' WHERE "allergen_verification" = 'VERIFIED';
