-- CreateEnum
CREATE TYPE "RedistributionOfferMode" AS ENUM ('DONATION', 'SALE');

-- CreateEnum
CREATE TYPE "RedistributionOfferAudience" AS ENUM ('EVERYONE', 'ORGANISATIONS', 'INDIVIDUALS');

-- CreateEnum
CREATE TYPE "RedistributionOfferStatus" AS ENUM ('AVAILABLE', 'CANCELLED');

-- CreateTable
CREATE TABLE "redistribution_offers" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "restaurant_location_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "plan_revision" INTEGER NOT NULL,
    "unit" "MeasurementUnit" NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "mode" "RedistributionOfferMode" NOT NULL,
    "audience" "RedistributionOfferAudience" NOT NULL,
    "price_minor" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "collection_start" TIMESTAMPTZ(3) NOT NULL,
    "collection_end" TIMESTAMPTZ(3) NOT NULL,
    "notes" VARCHAR(1000) NOT NULL,
    "status" "RedistributionOfferStatus" NOT NULL DEFAULT 'AVAILABLE',
    "request_key" UUID NOT NULL,
    "payload_hash" CHAR(64) NOT NULL,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelled_by" TEXT,
    "cancelled_at" TIMESTAMPTZ(3),

    CONSTRAINT "redistribution_offers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "redistribution_offer_location_idx" ON "redistribution_offers"("organisation_id", "restaurant_location_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "redistribution_offer_allocation_idx" ON "redistribution_offers"("batch_id", "status", "collection_end");

-- CreateIndex
CREATE UNIQUE INDEX "redistribution_offer_request_key" ON "redistribution_offers"("organisation_id", "restaurant_location_id", "request_key");

-- CreateIndex
CREATE UNIQUE INDEX "expiry_plan_offer_scope_key" ON "expiry_action_plans"("id", "batch_id", "organisation_id", "restaurant_location_id", "unit");

-- AddForeignKey
ALTER TABLE "redistribution_offers" ADD CONSTRAINT "redistribution_offers_plan_id_batch_id_organisation_id_res_fkey" FOREIGN KEY ("plan_id", "batch_id", "organisation_id", "restaurant_location_id", "unit") REFERENCES "expiry_action_plans"("id", "batch_id", "organisation_id", "restaurant_location_id", "unit") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "redistribution_offers" ADD CONSTRAINT "redistribution_offer_values" CHECK (
  quantity > 0 AND quantity < 'Infinity'::numeric AND plan_revision > 0
  AND collection_end > collection_start
  AND price_minor BETWEEN 0 AND 1000000
  AND ((mode = 'DONATION' AND price_minor = 0) OR (mode = 'SALE' AND price_minor > 0))
  AND ((status = 'AVAILABLE' AND cancelled_at IS NULL AND cancelled_by IS NULL)
    OR (status = 'CANCELLED' AND cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL))
);
