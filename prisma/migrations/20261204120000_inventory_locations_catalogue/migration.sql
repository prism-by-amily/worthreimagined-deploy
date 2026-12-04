-- CreateEnum
CREATE TYPE "TrackingMode" AS ENUM ('PACKAGED', 'BULK');

-- CreateEnum
CREATE TYPE "MeasurementUnit" AS ENUM ('G', 'KG', 'ML', 'L', 'EACH');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('UNKNOWN', 'UNVERIFIED', 'VERIFIED');

-- CreateEnum
CREATE TYPE "DateType" AS ENUM ('USE_BY', 'BEST_BEFORE', 'NOT_APPLICABLE', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "QuantityQuality" AS ENUM ('VERIFIED', 'ESTIMATED');

-- CreateEnum
CREATE TYPE "StorageType" AS ENUM ('AMBIENT', 'CHILLED', 'FROZEN');

-- CreateEnum
CREATE TYPE "Disposition" AS ENUM ('ACCEPTED', 'QUARANTINED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ContainerState" AS ENUM ('SEALED', 'OPENED', 'CONSUMED', 'DISCARDED');

-- CreateEnum
CREATE TYPE "StockBucket" AS ENUM ('EXTERNAL', 'AVAILABLE', 'QUARANTINED', 'REJECTED', 'CONSUMED', 'DISCARDED');

-- CreateEnum
CREATE TYPE "CostBasis" AS ENUM ('PER_CONTAINER', 'PER_UNIT', 'TOTAL_BATCH');

-- CreateTable
CREATE TABLE "restaurant_locations" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "country" CHAR(2) NOT NULL DEFAULT 'GB',
    "time_zone" TEXT NOT NULL DEFAULT 'Europe/London',
    "currency" CHAR(3) NOT NULL DEFAULT 'GBP',
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "restaurant_locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "location_memberships" (
    "organisation_id" UUID NOT NULL,
    "restaurant_location_id" UUID NOT NULL,
    "user_id" TEXT NOT NULL,
    "can_register_stock" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "location_memberships_pkey" PRIMARY KEY ("restaurant_location_id","user_id")
);

-- CreateTable
CREATE TABLE "product_categories" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "normalised_name" TEXT NOT NULL,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "product_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "normalised_name" TEXT NOT NULL,
    "brand" VARCHAR(100),
    "category_id" UUID,
    "barcode" VARCHAR(64),
    "packaging_type" VARCHAR(80),
    "tracking_mode" "TrackingMode" NOT NULL,
    "quantity_per_container" DECIMAL(20,6),
    "unit" "MeasurementUnit" NOT NULL,
    "storage_type" "StorageType" NOT NULL,
    "storage_instructions" TEXT,
    "temperature_check_required" BOOLEAN NOT NULL DEFAULT false,
    "minimum_delivery_temperature" DECIMAL(6,2),
    "maximum_delivery_temperature" DECIMAL(6,2),
    "manufacturer_opening_instructions" TEXT,
    "opening_life_hours" DECIMAL(12,3),
    "opening_rule_verification" "VerificationStatus" NOT NULL DEFAULT 'UNKNOWN',
    "safety_verified_by" TEXT,
    "safety_verified_at" TIMESTAMPTZ(3),
    "safety_evidence" TEXT,
    "allergens" JSONB,
    "allergen_verification" "VerificationStatus" NOT NULL DEFAULT 'UNKNOWN',
    "minimum_stock_level" DECIMAL(20,6),
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "normalised_name" TEXT NOT NULL,
    "account_reference" VARCHAR(100),
    "email" VARCHAR(254),
    "phone" VARCHAR(40),
    "created_by" TEXT NOT NULL,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "storage_locations" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "restaurant_location_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "type" "StorageType" NOT NULL,
    "quarantine" BOOLEAN NOT NULL DEFAULT false,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "storage_locations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "restaurant_locations_organisation_id_archived_at_idx" ON "restaurant_locations"("organisation_id", "archived_at");

-- CreateIndex
CREATE UNIQUE INDEX "restaurant_locations_id_organisation_id_key" ON "restaurant_locations"("id", "organisation_id");

-- CreateIndex
CREATE INDEX "location_memberships_organisation_id_user_id_idx" ON "location_memberships"("organisation_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_categories_id_organisation_id_key" ON "product_categories"("id", "organisation_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_categories_organisation_id_normalised_name_key" ON "product_categories"("organisation_id", "normalised_name");

-- CreateIndex
CREATE INDEX "products_organisation_id_normalised_name_idx" ON "products"("organisation_id", "normalised_name");

-- CreateIndex
CREATE UNIQUE INDEX "products_id_organisation_id_key" ON "products"("id", "organisation_id");

-- CreateIndex
CREATE UNIQUE INDEX "products_organisation_id_barcode_key" ON "products"("organisation_id", "barcode");

-- CreateIndex
CREATE INDEX "suppliers_organisation_id_normalised_name_idx" ON "suppliers"("organisation_id", "normalised_name");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_id_organisation_id_key" ON "suppliers"("id", "organisation_id");

-- CreateIndex
CREATE UNIQUE INDEX "storage_locations_id_organisation_id_restaurant_location_id_key" ON "storage_locations"("id", "organisation_id", "restaurant_location_id");

-- CreateIndex
CREATE UNIQUE INDEX "storage_locations_restaurant_location_id_name_key" ON "storage_locations"("restaurant_location_id", "name");

-- AddForeignKey
ALTER TABLE "restaurant_locations" ADD CONSTRAINT "restaurant_locations_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_memberships" ADD CONSTRAINT "location_memberships_restaurant_location_id_organisation_i_fkey" FOREIGN KEY ("restaurant_location_id", "organisation_id") REFERENCES "restaurant_locations"("id", "organisation_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_memberships" ADD CONSTRAINT "location_memberships_organisation_id_user_id_fkey" FOREIGN KEY ("organisation_id", "user_id") REFERENCES "memberships"("organisation_id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_organisation_id_fkey" FOREIGN KEY ("category_id", "organisation_id") REFERENCES "product_categories"("id", "organisation_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "storage_locations" ADD CONSTRAINT "storage_locations_restaurant_location_id_organisation_id_fkey" FOREIGN KEY ("restaurant_location_id", "organisation_id") REFERENCES "restaurant_locations"("id", "organisation_id") ON DELETE RESTRICT ON UPDATE CASCADE;

