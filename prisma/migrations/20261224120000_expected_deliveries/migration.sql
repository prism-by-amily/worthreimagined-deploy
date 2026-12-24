-- Expected deliveries. Managers note which supplier is coming and when. These
-- rows never change stock: one closes when its delivery is registered, or when
-- a manager marks it as arrived or removes it.

-- CreateEnum
CREATE TYPE "ExpectedDeliveryStatus" AS ENUM ('EXPECTED', 'ARRIVED', 'CANCELLED');

-- CreateTable
CREATE TABLE "expected_deliveries" (
    "id" UUID NOT NULL,
    "organisation_id" UUID NOT NULL,
    "restaurant_location_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "expected_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "ExpectedDeliveryStatus" NOT NULL DEFAULT 'EXPECTED',
    "receipt_id" UUID,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "request_key" UUID NOT NULL,
    "payload_hash" CHAR(64) NOT NULL,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expected_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "expected_deliveries_open_idx" ON "expected_deliveries"("organisation_id", "restaurant_location_id", "status", "expected_at");

-- CreateIndex
CREATE INDEX "expected_deliveries_organisation_id_supplier_id_idx" ON "expected_deliveries"("organisation_id", "supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "expected_deliveries_receipt_key" ON "expected_deliveries"("receipt_id", "organisation_id", "restaurant_location_id");

-- CreateIndex
CREATE UNIQUE INDEX "expected_deliveries_organisation_id_request_key_key" ON "expected_deliveries"("organisation_id", "request_key");

-- AddForeignKey
ALTER TABLE "expected_deliveries" ADD CONSTRAINT "expected_deliveries_supplier_id_organisation_id_fkey" FOREIGN KEY ("supplier_id", "organisation_id") REFERENCES "suppliers"("id", "organisation_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expected_deliveries" ADD CONSTRAINT "expected_deliveries_location_fkey" FOREIGN KEY ("restaurant_location_id", "organisation_id") REFERENCES "restaurant_locations"("id", "organisation_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expected_deliveries" ADD CONSTRAINT "expected_deliveries_receipt_fkey" FOREIGN KEY ("receipt_id", "organisation_id", "restaurant_location_id") REFERENCES "stock_receipts"("id", "organisation_id", "restaurant_location_id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules Prisma can't express.
ALTER TABLE "expected_deliveries"
  ADD CONSTRAINT "expected_delivery_revision" CHECK (revision > 0),
  ADD CONSTRAINT "expected_delivery_receipt" CHECK (receipt_id IS NULL OR status = 'ARRIVED');
