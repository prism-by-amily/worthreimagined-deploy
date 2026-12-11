ALTER TABLE "redistribution_offers"
  ADD COLUMN "deleted_by" TEXT,
  ADD COLUMN "deleted_at" TIMESTAMPTZ(3);

ALTER TABLE "redistribution_offers"
  ADD CONSTRAINT "redistribution_offer_deletion_metadata"
  CHECK ((deleted_at IS NULL AND deleted_by IS NULL)
    OR (deleted_at IS NOT NULL AND deleted_by IS NOT NULL));
